package main

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

type radarTransport func(*http.Request) (*http.Response, error)

func (fn radarTransport) RoundTrip(r *http.Request) (*http.Response, error) { return fn(r) }

func TestRadarLifecycle(t *testing.T) {
	r := newRadar("LIVE", filepath.Join(t.TempDir(), "meteo"))
	b, err := assets.ReadFile("fixtures/radar/munchique.gif")
	must(t, err)
	now := time.Date(2026, 12, 29, 20, 6, 0, 0, time.UTC)
	r.now = func() time.Time { return now }
	kind, code, body := "image/gif", 200, b
	calls := 0
	client := &http.Client{Transport: radarTransport(func(q *http.Request) (*http.Response, error) {
		calls++
		if q.URL.String() != radarBase+"Munchique_Basemap.gif" {
			t.Fatal(q.URL)
		}
		if calls > 1 && q.Header.Get("If-None-Match") != "sample" {
			t.Fatal("missing validator")
		}
		h := http.Header{}
		h.Set("Content-Type", kind)
		h.Set("ETag", "sample")
		h.Set("Retry-After", "120")
		return &http.Response{StatusCode: code, ContentLength: int64(len(body)), Body: io.NopCloser(bytes.NewReader(body)), Header: h}, nil
	})}
	fetch := func() error { _, e := r.poll(t.Context(), client, "munchique"); return e }
	must(t, fetch())
	s := r.items["munchique"].current
	if len(s.Frames) != 17 || latest(s).Hour() != 19 || latest(s).Minute() != 56 {
		t.Fatal("wrong clock")
	}
	status := func() any { return r.manifest(now)["products"].(map[string]object)["munchique"]["status"] }
	if status() != "FRESH" {
		t.Fatal(status())
	}
	now = now.Add(40 * time.Minute)
	must(t, fetch())
	code = 304
	must(t, fetch())
	if status() != "STALE" || r.items["munchique"].current != s {
		t.Fatal("rejuvenated")
	}
	code = 429
	wait, e := r.poll(t.Context(), client, "munchique")
	if e == nil || wait != 120*time.Second {
		t.Fatal(wait, e)
	}
	code = 200
	kind = "text/html"
	if fetch() == nil {
		t.Fatal("accepted HTML")
	}
	kind = "image/gif"
	body = b[:300]
	if fetch() == nil {
		t.Fatal("accepted corrupt input")
	}
	r.publish("munchique", nil, "RADAR_FORMAT")
	if r.items["munchique"].current != s || r.items["composite"].current != nil {
		t.Fatal("isolation")
	}
	restored, e := r.restore(t.Context(), "munchique")
	must(t, e)
	if restored.Hash != s.Hash || restored.Frames[0] != s.Frames[0] || restored.Received != s.Received {
		t.Fatal("restore")
	}
	must(t, os.WriteFile(filepath.Join(r.dir, "munchique.json"), []byte("{}"), 0600))
	if _, e = r.restore(t.Context(), "munchique"); e == nil {
		t.Fatal("bad cache")
	}
	router := r.handler(http.NotFoundHandler())
	before := calls
	for path, want := range map[string]int{radarPath: 200, s.Original: 200, s.Frames[1].URL: 200, radarPath + "?x=1": 400, radarPath + "/other": 404, radarPath + "/munchique/test.png": 404} {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want {
			t.Error(path, w.Code)
		}
		if path == s.Original && !bytes.Equal(w.Body.Bytes(), b) {
			t.Error("original mismatch")
		}
		if path == radarPath && bytes.Contains(w.Body.Bytes(), []byte("GIF89a")) {
			t.Error("raw in metadata")
		}
		if path == s.Frames[1].URL && w.Header().Get("ETag") == "" {
			t.Error("missing etag")
		}
	}
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest("POST", radarPath, nil))
	if w.Code != 405 || before != calls {
		t.Fatal("read only")
	}
}
func TestRadarRevision(t *testing.T) {
	now := time.Date(2026, 12, 29, 20, 0, 0, 0, time.UTC)
	prev := &sequence{Received: now, Frames: []frame{{Observed: now, First: now, URL: "one"}}}
	x := &sequence{Received: now.Add(time.Minute), Frames: []frame{{Observed: now, First: now.Add(time.Minute), URL: "two"}}}
	must(t, merge(x, prev))
	if x.Frames[0].First != now || x.Frames[0].URL != "two" {
		t.Fatal("revision")
	}
	x.Frames[0].Observed = now.Add(-time.Minute)
	if !errors.Is(merge(x, prev), errClock) {
		t.Fatal("backwards")
	}
	b, _ := assets.ReadFile("fixtures/radar/munchique.gif")
	if _, e := decodeRadar(t.Context(), "composite", b, now); e != errDimensions {
		t.Fatal(e)
	}
	if _, e := decodeRadar(t.Context(), "munchique", b, now.Add(-4*time.Hour)); e != errClock {
		t.Fatal(e)
	}
	if _, e := decodeRadar(t.Context(), "munchique", b, now.Add(100*time.Hour)); e != errClock {
		t.Fatal(e)
	}
}
