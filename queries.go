package main

import (
	"database/sql"
	"encoding/json"
	"time"
)

const selectReading = `SELECT value,observed,raw,first_seen,last_seen,provider_received,qc,conflict
 FROM observations WHERE station=? AND sensor=? `

type scanner interface{ Scan(...any) error }

func readValue(row scanner, now time.Time) (object, error) {
	var v *float64
	var raw, observed, first, last, received *string
	var qc *int
	var conflict int
	err := row.Scan(&v, &observed, &raw, &first, &last, &received, &qc, &conflict)
	status := "NO_DATA"
	if err != nil && err != sql.ErrNoRows {
		return nil, err
	}
	if err == nil {
		status = "UNVERIFIED_TIME"
		if conflict != 0 {
			v = nil
			status = "CONFLICT"
		} else if observed != nil {
			at, err := time.Parse(time.RFC3339Nano, *observed)
			if err == nil && !at.After(now) {
				status = "FRESH"
				if now.Sub(at) > time.Duration(*catalog.Sources["metar"].FreshMinutes)*time.Minute {
					status = "STALE"
				}
			}
		}
	}
	return object{"value": v, "observedAt": observed, "rawTime": raw, "receivedAt": first, "lastSeen": last, "providerReceivedAt": received, "qc": qc, "status": status}, nil
}
func (s *store) detail(p point, now time.Time) (object, error) {
	readings := make([]object, 0, len(p.Sensors))
	field, order := "latest", "ORDER BY observed DESC LIMIT 1"
	if p.SourceID == "ideam" {
		field, order = "sample", "ORDER BY first_seen DESC,raw DESC LIMIT 1"
	}
	for _, v := range p.Sensors {
		r, err := readValue(s.QueryRow(selectReading+order, p.ID, v.SensorID), now)
		if err != nil {
			return nil, err
		}
		entry := v.public()
		entry["latest"] = nil
		entry["sample"] = nil
		entry[field] = r
		readings = append(readings, entry)
	}
	return object{"id": p.ID, "name": p.Name, "sourceId": p.SourceID, "latitude": p.Latitude, "longitude": p.Longitude, "sensors": readings}, nil
}
func (s *store) history(p point, v sensor, hours int, now time.Time) (object, error) {
	basis, query := "OBSERVED_AT", "AND observed BETWEEN ? AND ? ORDER BY observed DESC LIMIT 2001"
	if p.SourceID == "ideam" {
		basis, query = "FIRST_SEEN", "AND first_seen BETWEEN ? AND ? ORDER BY first_seen DESC,raw DESC LIMIT 2001"
	}
	rows, err := s.Query(selectReading+query, p.ID, v.SensorID, iso(now.Add(-time.Duration(hours)*time.Hour)), iso(now))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []object{}
	for rows.Next() {
		r, err := readValue(rows, now)
		if err != nil {
			return nil, err
		}
		list = append(list, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	body := v.public()
	body["stationId"], body["sourceId"], body["hours"], body["basis"] = p.ID, p.SourceID, hours, basis
	body["truncated"], body["readings"] = len(list) > 2000, list[:min(len(list), 2000)]
	return body, nil
}
func (s *store) forecastView(now time.Time) (prediction, error) {
	var raw string
	f := prediction{Source: "forecast", Requested: catalog.Target, Status: "NO_DATA", Hours: []forecastHour{}}
	err := s.QueryRow("SELECT payload FROM forecast WHERE id=1").Scan(&raw)
	if err == sql.ErrNoRows {
		return f, nil
	}
	if err != nil {
		return f, err
	}
	if err = json.Unmarshal([]byte(raw), &f); err != nil {
		return f, err
	}
	hours := []forecastHour{}
	for _, h := range f.Hours {
		if h.Valid > iso(now) {
			hours = append(hours, h)
		}
	}
	f.Hours = hours
	f.Status = "UNVERIFIED_TIME"
	if f.Received != nil {
		t, e := time.Parse(time.RFC3339Nano, *f.Received)
		if e == nil && !t.After(now) {
			f.Status = "FRESH"
			if now.Sub(t) > time.Duration(*catalog.Sources["forecast"].FreshMinutes)*time.Minute {
				f.Status = "STALE"
			}
		}
	}
	if len(hours) == 0 {
		f.Status = "EXPIRED"
	}
	return f, nil
}
func (s *store) sources(replay bool) ([]object, error) {
	out := []object{}
	for _, id := range sourceIDs {
		item, err := state(s, id)
		if err != nil {
			return nil, err
		}
		c := catalog.Sources[id]
		item["id"], item["name"], item["url"], item["note"] = id, c.Name, c.URL, c.Note
		item["intervalMinutes"], item["freshMinutes"] = c.IntervalMinutes, c.FreshMinutes
		if replay {
			item["nextAttempt"] = nil
		}
		out = append(out, item)
	}
	return out, nil
}
