package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestProbeLiveValidation(t *testing.T) {
	s, now := sampleDB(t)
	app := service{s, "LIVE", func() time.Time { return now }}

	temperature := func(body object) object {
		return body["stations"].([]any)[0].(object)["sensors"].([]any)[0].(object)["latest"].(object)
	}

	cases := []struct {
		name   string
		mutate func(object)
		wantOK bool
	}{
		{"fresh", nil, true},
		{"replay", func(b object) {
			b["mode"] = "REPLAY"
		}, false},
		{"zero_accepted", func(b object) {
			b["sources"].([]any)[0].(object)["accepted"] = 0
		}, false},
		{"stale_metar", func(b object) {
			temperature(b)["status"] = "STALE"
		}, false},
		{"missing_temperature", func(b object) {
			temperature(b)["value"] = nil
		}, false},
		{"stale_forecast", func(b object) {
			b["forecast"].(object)["status"] = "STALE"
		}, false},
		{"empty_forecast", func(b object) {
			b["forecast"].(object)["hours"] = []any{}
		}, false},
		{"degraded_source", func(b object) {
			b["sources"].([]any)[1].(object)["status"] = "DEGRADED"
		}, false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			body := get(t, app, "/api/v1/overview")

			if tc.mutate != nil {
				tc.mutate(body)
			}

			server := httptest.NewServer(
				http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					response(w, 200, body)
				}),
			)
			defer server.Close()

			err := probe(server.URL, true)
			if (err == nil) != tc.wantOK {
				t.Fatalf("resultado inesperado: %v", err)
			}
		})
	}
}
