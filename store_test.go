package main

import (
	"compress/gzip"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func must(t testing.TB, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func dbFor(t testing.TB, path string) *store {
	t.Helper()
	s, e := openStore(path)
	must(t, e)
	t.Cleanup(func() { s.Close() })
	return s
}
func sampleDB(t testing.TB) (*store, time.Time) {
	t.Helper()
	s := dbFor(t, ":memory:")
	now, e := replay(s)
	must(t, e)
	return s, now
}
func get(t testing.TB, a service, path string) object {
	t.Helper()
	w := httptest.NewRecorder()
	a.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
	if w.Code != 200 {
		t.Fatalf("%s: %d %s", path, w.Code, w.Body)
	}
	var v object
	must(t, json.Unmarshal(w.Body.Bytes(), &v))
	return v
}
func TestReplay(t *testing.T) {
	s, now := sampleDB(t)
	a := service{s, "REPLAY", func() time.Time { return now }}
	v := get(t, a, "/api/v1/overview")
	if len(v["stations"].([]any)) != 5 || len(v["forecast"].(object)["hours"].([]any)) != 34 {
		t.Fatal("cobertura")
	}
	for _, tc := range []struct {
		id, key, status string
		value           float64
	}{
		{"SKPP", "temp", "FRESH", 26}, {"0026015010", "0240", "UNVERIFIED_TIME", 0}, {"0026027200", "0240", "UNVERIFIED_TIME", 1.6},
	} {
		h := get(t, a, "/api/v1/stations/"+tc.id+"/observations?sensorId="+tc.key)
		r := h["readings"].([]any)[0].(object)
		if r["value"] != tc.value || r["status"] != tc.status {
			t.Fatal(r)
		}
		if tc.id != "SKPP" && (r["observedAt"] != nil || h["basis"] != "FIRST_SEEN") {
			t.Fatal(r)
		}
	}
	now = now.Add(4 * time.Hour)
	if get(t, a, "/api/v1/forecast")["forecast"].(object)["status"] != "STALE" {
		t.Fatal("stale")
	}
	if get(t, a, "/api/v1/stations/SKPP")["station"].(object)["sensors"].([]any)[0].(object)["latest"].(object)["status"] != "STALE" {
		t.Fatal("stale")
	}
	now = now.Add(48 * time.Hour)
	f, e := s.forecastView(now)
	must(t, e)
	if f.Status != "EXPIRED" || len(f.Hours) != 0 {
		t.Fatal(f)
	}
}
func TestReadOnly(t *testing.T) {
	s := dbFor(t, ":memory:")
	a := service{s, "LIVE", time.Now}
	if get(t, a, "/healthz")["ok"] != true {
		t.Fatal("health")
	}
	if get(t, a, "/api/v1/overview")["forecast"].(object)["status"] != "NO_DATA" {
		t.Fatal("empty")
	}
	if get(t, a, "/api/v1/sources")["sources"].([]any)[0].(object)["status"] != "NOT_CHECKED" {
		t.Fatal("state")
	}
	prefix := "/api/v1/stations/SKPP/observations"
	for path, code := range map[string]int{"/": 200, "/app.js": 200, "/style.css": 200, "/andes.svg": 200, "/openapi.json": 200,
		"/fixtures/ideam.json": 404, "/data/tiempo.sqlite": 404, "/api/v1/missing": 404, prefix: 400, prefix + "?sensorId=x": 404,
		prefix + "?sensorId=temp&hours=0": 400, prefix + "?sensorId=temp&hours=9999": 400, prefix + "?sensorId=temp&sensorId=x": 400, prefix + "?sensorId=temp&hours=168": 200} {
		w := httptest.NewRecorder()
		a.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != code {
			t.Errorf("%s: %d", path, w.Code)
		}
	}
	w := httptest.NewRecorder()
	a.ServeHTTP(w, httptest.NewRequest("POST", "/api/v1/sources", nil))
	if w.Code != 405 {
		t.Fatal(w.Code)
	}
	s.Close()
	w = httptest.NewRecorder()
	a.ServeHTTP(w, httptest.NewRequest("GET", "/healthz", nil))
	if w.Code != 503 {
		t.Fatal(w.Code)
	}
}
func TestDedupConflictRetention(t *testing.T) {
	s, now := sampleDB(t)
	b := batch{Rows: []observation{{Station: "SKPP", Sensor: "temp", Raw: "1798480800", At: ptr("2026-12-28T18:00:00.000Z"), Value: 26}}}
	later := now.Add(time.Hour)
	result, e := s.commit("metar", b, later, later)
	must(t, e)
	if result["repeats"] != 1 || result["added"] != 0 {
		t.Fatal(result)
	}
	var first string
	must(t, s.QueryRow("SELECT first_seen FROM observations WHERE station='SKPP' AND sensor='temp' AND raw='1798480800'").Scan(&first))
	if first != "2026-12-28T18:44:38.120Z" {
		t.Error(first)
	}
	b.Rows[0].Value = 0
	result, e = s.commit("metar", b, later, later)
	must(t, e)
	if result["conflicts"] != 1 {
		t.Fatal(result)
	}
	r := get(t, service{s, "REPLAY", func() time.Time { return now }}, "/api/v1/stations/SKPP/observations?sensorId=temp")["readings"].([]any)[0].(object)
	if r["status"] != "CONFLICT" || r["value"] != nil {
		t.Fatal(r)
	}
	_, e = s.commit("metar", batch{}, later, later.Add(31*24*time.Hour))
	must(t, e)
	var count int
	must(t, s.QueryRow("SELECT (SELECT count(*) FROM observations)+(SELECT count(*) FROM discrepancies)").Scan(&count))
	if count != 0 {
		t.Fatal(count)
	}
}
func TestRollbackAndLastGood(t *testing.T) {
	s, now := sampleDB(t)
	before, e := s.forecastView(now)
	must(t, e)
	_, e = s.commit("forecast", batch{Failure: "HTTP_503"}, now, now)
	must(t, e)
	after, e := s.forecastView(now)
	must(t, e)
	if !reflect.DeepEqual(before, after) {
		t.Fatal("forecast changed")
	}
	b := batch{Rows: []observation{{Station: "SKPP", Sensor: "temp", Raw: "new"}, {Station: "missing", Sensor: "temp", Raw: "new"}}}
	if _, err := s.commit("metar", b, now, now); err == nil {
		t.Fatal("foreign key")
	}
	var n int
	must(t, s.QueryRow("SELECT count(*) FROM observations").Scan(&n))
	if n != 118 {
		t.Fatal(n)
	}
}
func TestBackupRestore(t *testing.T) {
	dir := t.TempDir()
	file, dest := filepath.Join(dir, "tiempo.sqlite"), filepath.Join(dir, "backup.sqlite")
	s := dbFor(t, file)
	now, e := replay(s)
	must(t, e)
	must(t, backup(file, dest))
	if backup(file, dest) == nil {
		t.Fatal("sobrescritura")
	}
	must(t, s.Close())
	for _, p := range []string{file, dest} {
		restored := dbFor(t, p)
		f, err := restored.forecastView(now)
		must(t, err)
		if len(f.Hours) != 34 {
			t.Fatal("hours")
		}
		var rows int
		must(t, restored.QueryRow("SELECT count(*) FROM observations").Scan(&rows))
		if rows != 118 {
			t.Fatal(rows)
		}
	}
}
func TestUnknownDatabase(t *testing.T) {
	file := filepath.Join(t.TempDir(), "other.db")
	db, e := sql.Open("sqlite3", file)
	must(t, e)
	_, e = db.Exec("CREATE TABLE unrelated(id INTEGER)")
	must(t, e)
	must(t, db.Close())
	if s, e := openStore(file); e == nil {
		s.Close()
		t.Fatal("unexpected schema")
	}
}

// Captured exclusively from v0.1 replay. No live user data.
func baseline(t *testing.T, name string) []byte {
	t.Helper()
	f, err := os.Open(filepath.Join("testdata", "node-v01."+name+".gz"))
	must(t, err)
	defer f.Close()
	z, err := gzip.NewReader(f)
	must(t, err)
	defer z.Close()
	body, err := io.ReadAll(z)
	must(t, err)
	return body
}

func TestNodeParity(t *testing.T) {
	path := filepath.Join(t.TempDir(), "original.sqlite")
	must(t, os.WriteFile(path, baseline(t, "db"), 0600))
	raw := baseline(t, "json")
	var responses map[string]object
	must(t, json.Unmarshal(raw, &responses))
	reference, now := sampleDB(t)
	dest := filepath.Join(t.TempDir(), "migrated.sqlite")
	must(t, backup(path, dest))
	fromNode := dbFor(t, dest)
	for i, s := range []*store{reference, fromNode} {
		a := service{s, "REPLAY", func() time.Time { return now }}
		for route, want := range responses {
			got := get(t, a, "/api/v1/"+route)
			if !reflect.DeepEqual(got, want) {
				t.Errorf("DB %d: %s", i, route)
				if !testing.Verbose() {
					continue
				}
				before, _ := json.Marshal(want)
				after, _ := json.Marshal(got)
				for k := range min(len(before), len(after)) {
					if before[k] != after[k] {
						t.Logf("diff %s / %s", before[k:min(k+80, len(before))], after[k:min(k+80, len(after))])
						break
					}
				}
			}
		}
		t.Logf("%d respuestas comparadas en la base %d", len(responses), i)
	}
}
func BenchmarkOverview(b *testing.B) {
	s, now := sampleDB(b)
	a := service{s, "REPLAY", func() time.Time { return now }}
	b.ResetTimer()
	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			w := httptest.NewRecorder()
			a.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/overview", nil))
			if w.Code != 200 {
				b.Error(fmt.Sprint(w.Code))
			}
		}
	})
}
