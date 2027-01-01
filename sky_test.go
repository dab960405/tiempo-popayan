package main

import (
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLandscapeOverview(t *testing.T) {
	s, now := sampleDB(t)
	a := service{s, "REPLAY", func() time.Time { return now }}
	const path = "/api/v1/overview"
	if _, ok := get(t, a, path)["sky"]; ok {
		t.Fatal("changed default response")
	}
	view := func() *skyReport {
		req := httptest.NewRequest("GET", path, nil)
		req.Header.Set("X-Popayan-Sky", "1")
		w := httptest.NewRecorder()
		a.ServeHTTP(w, req)
		var body struct{ Sky *skyReport }
		must(t, json.Unmarshal(w.Body.Bytes(), &body))
		if w.Code != 200 || w.Header().Get("Vary") != "X-Popayan-Sky" {
			t.Fatal(w.Code)
		}
		return body.Sky
	}
	sky := view()
	if sky == nil || sky.Observed != "2026-12-28T18:00:00.000Z" || sky.Cover != "BKN" || sky.Weather != "VCSH" {
		t.Fatal(sky)
	}
	fixed := now
	now = now.Add(3 * time.Hour)
	if view() != nil {
		t.Fatal("stale report")
	}
	now = fixed
	_, err := s.commit("metar", batch{Failure: "TIMEOUT"}, now, now)
	must(t, err)
	if view() != nil {
		t.Fatal("retained sky on error")
	}
}

func TestLandscapeValidation(t *testing.T) {
	var b batch
	b.rememberSky("2026-12-28T18:00:00.000Z", object{"cover": "SCT", "wxString": "-SHRA"})
	b.rememberSky("2026-12-28T17:00:00.000Z", object{"cover": "OVC", "wxString": "TSRA"})
	if b.sky.Cover != "SCT" || b.sky.Weather != "-SHRA" {
		t.Fatal(b.sky)
	}
	b.rememberSky(b.sky.Observed, object{"cover": "CLR"})
	if b.sky.Cover != "" || b.sky.Weather != "" {
		t.Fatal("ambiguous weather")
	}
	b.rememberSky("2026-12-28T19:00:00.000Z", object{"cover": "UNKNOWN", "wxString": "<RA>"})
	if b.sky.Cover != "" || b.sky.Weather != "" {
		t.Fatal("invalid weather")
	}
}

func TestLandscapeAssets(t *testing.T) {
	files, err := assets.ReadDir("web/landscapes")
	must(t, err)
	if len(files) != 9 {
		t.Fatal(len(files))
	}
	for _, f := range files {
		w := httptest.NewRecorder()
		a := service{}
		a.ServeHTTP(w, httptest.NewRequest("GET", "/landscapes/"+f.Name(), nil))
		if w.Code != 200 || w.Header().Get("Content-Type") != "image/webp" || w.Header().Get("Cache-Control") != "public, max-age=31536000, immutable" || w.Body.String()[8:12] != "WEBP" {
			t.Fatal(f.Name())
		}
	}
}
