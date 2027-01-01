package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"

	_ "github.com/ncruces/go-sqlite3/driver"
)

type store struct {
	sky *skyReport
	*sql.DB
	consistent sync.RWMutex
}
type querier interface{ QueryRow(string, ...any) *sql.Row }

func openStore(path string) (*store, error) {
	if path != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(path), 0750); err != nil {
			return nil, err
		}
	}
	db, err := sql.Open("sqlite3", path)
	if err != nil {
		return nil, err
	}
	// One local connection keeps connection settings and :memory: consistent.
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	s := &store{DB: db}
	if err = s.setup(); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

func (s *store) setup() error {
	var version, count int
	if err := s.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version == 0 {
		if err := s.QueryRow("SELECT count(*) FROM sqlite_master").Scan(&count); err != nil {
			return err
		}
		if count > 0 {
			return errors.New("base ajena al proyecto")
		}
		schema, err := assets.ReadFile("schema.sql")
		if err != nil {
			return err
		}
		if _, err = s.Exec(string(schema)); err != nil {
			return err
		}
	} else if version != 1 {
		return fmt.Errorf("versión de esquema no soportada: %d", version)
	}
	for _, q := range []string{"PRAGMA busy_timeout=3000", "PRAGMA foreign_keys=ON", "PRAGMA journal_mode=WAL"} {
		if _, err := s.Exec(q); err != nil {
			return err
		}
	}
	tx, err := s.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, p := range catalog.Stations {
		for _, v := range p.Sensors {
			if _, err := tx.Exec("INSERT OR IGNORE INTO sensors VALUES(?,?,?,?)", p.ID, v.SensorID, v.Unit, v.Variable); err != nil {
				return err
			}
			var name, unit string
			if err := tx.QueryRow("SELECT variable,unit FROM sensors WHERE station=? AND sensor=?", p.ID, v.SensorID).Scan(&name, &unit); err != nil {
				return err
			}
			if name != v.Variable || unit != v.Unit {
				return fmt.Errorf("sensor incompatible %s/%s", p.ID, v.SensorID)
			}
		}
	}
	return tx.Commit()
}
func (s *store) healthy() bool {
	var ok int
	err := s.QueryRow(`SELECT EXISTS(SELECT 1 FROM sensors) AND
 (SELECT user_version FROM pragma_user_version)=1 AND
 (SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('observations','discrepancies','sync','forecast'))=4`).Scan(&ok)
	return err == nil && ok == 1
}

func state(db querier, id string) (object, error) {
	var body string
	err := db.QueryRow("SELECT payload FROM sync WHERE id=?", id).Scan(&body)
	if err == sql.ErrNoRows {
		return object{"status": "NOT_CHECKED", "attemptAt": nil, "lastSuccess": nil, "lastData": nil, "nextAttempt": nil, "cause": nil}, nil
	}
	if err != nil {
		return nil, err
	}
	var info object
	if err = json.Unmarshal([]byte(body), &info); err != nil || info == nil {
		return nil, errors.New("estado de fuente inválido")
	}
	return info, nil
}

func (s *store) commit(id string, b batch, started, now time.Time) (object, error) {
	// An overview spans multiple queries. A committed batch must not split a response.
	s.consistent.Lock()
	defer s.consistent.Unlock()
	tx, err := s.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	old, err := state(tx, id)
	if err != nil {
		return nil, err
	}
	if _, err = tx.Exec(`DELETE FROM observations WHERE rowid IN
 (SELECT rowid FROM observations WHERE coalesce(observed,first_seen)<? LIMIT 5000)`, iso(now.Add(-30*24*time.Hour))); err != nil {
		return nil, err
	}
	at := iso(now)
	added, repeats, conflicts := 0, 0, 0
	lookup, err := tx.Prepare("SELECT value,conflict FROM observations WHERE station=? AND sensor=? AND raw=?")
	if err != nil {
		return nil, err
	}
	defer lookup.Close()
	put, err := tx.Prepare("INSERT INTO observations VALUES(?,?,?,?,?,?,?,?,?,0)")
	if err != nil {
		return nil, err
	}
	defer put.Close()
	seen, err := tx.Prepare("UPDATE observations SET last_seen=?,conflict=max(conflict,?) WHERE station=? AND sensor=? AND raw=?")
	if err != nil {
		return nil, err
	}
	defer seen.Close()
	for _, r := range b.Rows {
		var previous float64
		var conflict int
		err = lookup.QueryRow(r.Station, r.Sensor, r.Raw).Scan(&previous, &conflict)
		if err == sql.ErrNoRows {
			_, err = put.Exec(r.Station, r.Sensor, r.Raw, r.At, r.Value, r.ProviderReceived, r.QC, at, at)
			if err != nil {
				return nil, err
			}
			added++
			continue
		}
		if err != nil {
			return nil, err
		}
		if previous != r.Value {
			if _, err = tx.Exec("INSERT OR IGNORE INTO discrepancies VALUES(?,?,?,?,?)", r.Station, r.Sensor, r.Raw, r.Value, at); err != nil {
				return nil, err
			}
			conflict = 1
		}
		if _, err = seen.Exec(at, conflict, r.Station, r.Sensor, r.Raw); err != nil {
			return nil, err
		}
		if conflict != 0 {
			conflicts++
		} else {
			repeats++
		}
	}
	accepted := len(b.Rows)
	if b.Forecast != nil {
		accepted = len(b.Forecast.Hours)
		raw, err := json.Marshal(b.Forecast)
		if err != nil {
			return nil, err
		}
		if _, err = tx.Exec("INSERT OR REPLACE INTO forecast VALUES(1,?)", string(raw)); err != nil {
			return nil, err
		}
	}
	var cause any
	status := "OK"
	switch {
	case b.Failure != "":
		status, cause = "ERROR", b.Failure
	case b.Truncated:
		status, cause = "DEGRADED", "PAGE_LIMIT"
	case conflicts > 0:
		status, cause = "DEGRADED", "CONFLICT"
	case b.Rejected > 0:
		status, cause = "DEGRADED", "PARTIAL"
	case accepted == 0:
		status = "NO_DATA"
	}
	if b.Failure == "" {
		old["lastSuccess"] = at
	}
	if accepted > 0 {
		old["lastData"] = at
	}
	delay := max(time.Duration(catalog.Sources[id].IntervalMinutes)*time.Minute, b.Retry)
	info := object{"status": status, "cause": cause, "attemptAt": iso(started), "finishedAt": at, "durationMs": now.Sub(started).Milliseconds(),
		"lastSuccess": old["lastSuccess"], "lastData": old["lastData"], "nextAttempt": iso(now.Add(delay)),
		"accepted": accepted, "added": added, "repeats": repeats, "conflicts": conflicts, "rejected": b.Rejected, "truncated": b.Truncated}
	raw, err := json.Marshal(info)
	if err != nil {
		return nil, err
	}
	if _, err = tx.Exec("INSERT OR REPLACE INTO sync VALUES(?,?)", id, string(raw)); err != nil {
		return nil, err
	}
	if err = tx.Commit(); err == nil && id == "metar" {
		s.sky = nil
		if status == "OK" {
			s.sky = b.sky
		}
	}
	return info, err
}

func backup(path, dest string) error {
	if _, err := os.Stat(path); err != nil {
		return err
	}
	file, err := os.OpenFile(dest, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	if err = file.Close(); err != nil {
		return err
	}
	db, err := sql.Open("sqlite3", path)
	if err != nil {
		return err
	}
	defer db.Close()
	if !(&store{DB: db}).healthy() {
		return errors.New("origen incompatible")
	}
	if _, err = db.Exec("VACUUM INTO ?", dest); err != nil {
		return err
	}
	out, err := sql.Open("sqlite3", dest)
	if err != nil {
		return err
	}
	defer out.Close()
	var check string
	if err = out.QueryRow("PRAGMA integrity_check").Scan(&check); err != nil {
		return err
	}
	if check != "ok" || out.QueryRow("PRAGMA foreign_key_check").Scan() != sql.ErrNoRows {
		return errors.New("copia no válida")
	}
	return nil
}
