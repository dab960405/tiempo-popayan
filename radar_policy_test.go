package main

import (
	"bytes"
	"image"
	"io"
	"net/http"
	"path/filepath"
	"testing"
	"time"
)

func TestRadarAutomaticChoice(t *testing.T) {
	now := time.Date(2026, 12, 29, 20, 6, 0, 0, time.UTC)
	r := newRadar("LIVE", filepath.Join(t.TempDir(), "meteo"))
	set := func(key string, age time.Duration) {
		r.items[key].current = &sequence{Frames: []frame{{Observed: now.Add(-age)}}}
	}
	check := func(want string) {
		t.Helper()
		if got := r.manifest(now)["preferred"]; got != want {
			t.Fatalf("preferred = %v, want %q", got, want)
		}
	}
	check("")
	set("composite", time.Minute)
	check("composite")
	set("munchique", 29*time.Minute)
	check("munchique")
	set("munchique", 30*time.Minute)
	check("composite")
	set("composite", time.Hour)
	check("munchique")
	set("munchique", 2*time.Hour)
	check("composite")
	set("munchique", time.Minute)
	check("munchique")
	r.mode = "REPLAY"
	check("munchique")
}

func TestRadarRetryDelay(t *testing.T) {
	for _, tc := range []struct {
		cause       string
		failures    int
		after, want time.Duration
	}{
		{"NETWORK", 1, 0, 90 * time.Second}, {"RADAR_LENGTH", 1, 0, 90 * time.Second},
		{"HTTP_503", 1, time.Minute, 90 * time.Second}, {"HTTP_503", 1, time.Hour, time.Hour},
		{"HTTP_429", 1, time.Minute, 10 * time.Minute}, {"RADAR_GRID", 1, 0, 10 * time.Minute},
		{"TIMEOUT", 2, 0, 10 * time.Minute}, {"TIMEOUT", 3, 0, 20 * time.Minute},
		{"TIMEOUT", 4, 0, 40 * time.Minute}, {"TIMEOUT", 20, 0, 40 * time.Minute},
	} {
		if got := retryDelay(10*time.Minute, tc.failures, tc.cause, tc.after); got != tc.want {
			t.Errorf("%+v got %v", tc, got)
		}
	}
}

func TestRadarFailureDetail(t *testing.T) {
	r := newRadar("LIVE", filepath.Join(t.TempDir(), "meteo"))
	r.now = func() time.Time { return time.Date(2026, 12, 29, 20, 6, 0, 0, time.UTC) }
	fixture, err := assets.ReadFile("fixtures/radar/munchique.gif")
	must(t, err)
	p := r.items["munchique"]
	var valid *sequence
	for _, tc := range []struct {
		typ   string
		body  []byte
		extra int
		want  error
	}{
		{"application/octet-stream", fixture, 0, nil},
		{"text/html", []byte("<html>"), 0, errType},
		{"image/gif", fixture[:32], 23, errLength},
		{"image/gif", []byte("broken"), 0, errSignature},
		{"image/gif", fixture[:7], 0, errTruncated},
	} {
		client := &http.Client{Transport: radarTransport(func(*http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: 200, ContentLength: int64(len(tc.body) + tc.extra), Header: http.Header{"Content-Type": {tc.typ}}, Body: io.NopCloser(bytes.NewReader(tc.body))}, nil
		})}
		_, err := r.poll(t.Context(), client, "munchique")
		if err != tc.want {
			t.Fatalf("got %v want %v", err, tc.want)
		}
		if err == nil {
			valid = p.current
		}
		if valid == nil || valid != p.current {
			t.Fatal("lost valid sequence")
		}
		n := len(tc.body)
		if err == errType {
			n = 0
		}
		if p.transfer != (transferInfo{200, tc.typ, int64(len(tc.body) + tc.extra), n}) {
			t.Fatal(p.transfer)
		}
	}
	for _, f := range fit.Products {
		m := symbols(image.NewRGBA(image.Rect(0, 0, 1, 1)), f)
		if m.City[2] != 0 || m.Antenna[0] != 0 {
			t.Fatal("false positive on blank input")
		}
	}
}
