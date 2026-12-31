package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

func fixture(t *testing.T, id string) []byte {
	t.Helper()
	data, e := assets.ReadFile("fixtures/" + id + ".json")
	must(t, e)
	return data
}
func TestIDEAMValidation(t *testing.T) {
	var records []object
	must(t, json.Unmarshal(fixture(t, "ideam"), &records))
	if len(records) != 70 {
		t.Fatal(len(records))
	}
	r := records[0]
	if _, ok := parseIDEAM(r); !ok {
		t.Fatal("valid row")
	}
	for _, c := range []object{{"codigoestacion": 26015010}, {"codigosensor": "x"}, {"valorobservado": ""}, {"valorobservado": nil}, {"valorobservado": "-9999"}, {"fechaobservacion": "2026-02-31T00:00:00.000"}, {"unidadmedida": "mm/h"}, {"latitud": nil}, {"descripcionsensor": "Nivel"}} {
		for k, v := range c {
			saved := r[k]
			r[k] = v
			if _, ok := parseIDEAM(r); ok {
				t.Errorf("accepted %s", k)
			}
			r[k] = saved
		}
	}
}
func TestMETARValidation(t *testing.T) {
	var rows []object
	must(t, json.Unmarshal(fixture(t, "metar"), &rows))
	r := rows[0]
	b := batch{}
	now := time.Unix(1798480800, 0)
	addMETAR(&b, r, now.Add(-time.Minute))
	r["icaoId"] = "SKBO"
	addMETAR(&b, r, now)
	if len(b.Rows) != 0 || b.Rejected != 2 {
		t.Fatal(b)
	}
	r["icaoId"] = "SKPP"
	r["temp"] = nil
	r["wspd"] = float64(0)
	addMETAR(&b, r, now)
	if len(b.Rows) != 3 || b.Rows[1].Sensor != "wspd" || b.Rows[1].Value != 0 {
		t.Fatal(b)
	}
}

var frozen = time.Date(2026, 12, 28, 18, 44, 38, 0, time.UTC)

func TestForecastValidation(t *testing.T) {
	for _, mutate := range []func(*forecastPayload){
		func(v *forecastPayload) { v.Hourly.Time = v.Hourly.Time[1:] },
		func(v *forecastPayload) { v.Hourly.Time[2] = v.Hourly.Time[1] },
		func(v *forecastPayload) { v.Hourly.Chance[1] = ptr(110.0) },
		func(v *forecastPayload) { v.Hourly.Temp = make([]*float64, 48) },
		func(v *forecastPayload) { v.Units["precipitation"] = "inch" },
		func(v *forecastPayload) { v.Offset = 0 },
		func(v *forecastPayload) { v.Latitude = 30 },
	} {
		var v forecastPayload
		must(t, json.Unmarshal(fixture(t, "forecast"), &v))
		mutate(&v)
		raw, e := json.Marshal(v)
		must(t, e)
		if _, err := forecast(raw, frozen, 48); err == nil {
			t.Fatal("accepted invalid forecast")
		}
	}
	var v forecastPayload
	must(t, json.Unmarshal(fixture(t, "forecast"), &v))
	v.Hourly.Rain[14] = nil
	raw, e := json.Marshal(v)
	must(t, e)
	b, e := forecast(raw, frozen, 48)
	must(t, e)
	if b.Forecast.Hours[0].Precipitation != nil || b.Forecast.Issued != nil || b.Rejected != 1 {
		t.Fatal(b)
	}
}

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func reply(status int, typ, body string) *http.Response {
	return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {typ}}, Body: io.NopCloser(strings.NewReader(body))}
}
func TestExternalErrors(t *testing.T) {
	for _, tc := range []struct {
		status     int
		body, kind string
	}{
		{204, "", ""}, {429, "", "HTTP_429"}, {503, "", "HTTP_503"}, {200, "{", "INVALID_JSON"},
		{200, "null", "SCHEMA"}, {200, "[{}]", "NO_VALID_ROWS"}, {200, strings.Repeat("x", maxBytes+1), "SIZE"},
	} {
		c := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
			res := reply(tc.status, "application/json", tc.body)
			if tc.status == 429 {
				res.Header.Set("Retry-After", "7200")
			}
			return res, nil
		})}
		b := collect(t.Context(), c, "metar", time.Now)
		if b.Failure != tc.kind || (tc.status == 429 && b.Retry != 2*time.Hour) {
			t.Fatal(tc.kind, b)
		}
	}
	if retryAfter(frozen.Add(time.Hour).Format(http.TimeFormat), frozen) != time.Hour {
		t.Fatal("retry")
	}
	c := &http.Client{Transport: transport(func(*http.Request) (*http.Response, error) { return reply(200, "text/html", "[]"), nil })}
	if collect(t.Context(), c, "metar", time.Now).Failure != "CONTENT_TYPE" {
		t.Fatal("content type")
	}
	c.Transport = transport(func(*http.Request) (*http.Response, error) { return nil, context.DeadlineExceeded })
	if collect(t.Context(), c, "metar", time.Now).Failure != "TIMEOUT" {
		t.Fatal("timeout")
	}
}
func TestPaging(t *testing.T) {
	var rows []json.RawMessage
	must(t, json.Unmarshal(fixture(t, "ideam"), &rows))
	page := "[" + strings.Repeat(string(rows[0])+",", 999) + string(rows[0]) + "]"
	for _, capReached := range []bool{true, false} {
		calls := 0
		c := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
			q := r.URL.Query()
			if !strings.Contains(q.Get("$where"), "0026015010") || !strings.Contains(q.Get("$order"), ":id") || q.Get("$offset") != strconv.Itoa(calls*1000) {
				t.Fatal(q)
			}
			calls++
			if !capReached && calls == 2 {
				return reply(200, "application/json", string(fixture(t, "ideam"))), nil
			}
			return reply(200, "application/json", page), nil
		})}
		b := collect(t.Context(), c, "ideam", time.Now)
		if capReached != b.Truncated || capReached && len(b.Rows) != 4000 || !capReached && len(b.Rows) != 1070 {
			t.Fatal(b.Failure, len(b.Rows))
		}
	}
}
func TestProviderIsolationAndRecovery(t *testing.T) {
	s := dbFor(t, ":memory:")
	var v forecastPayload
	must(t, json.Unmarshal(fixture(t, "forecast"), &v))
	h := &v.Hourly
	for i := 0; i < 24; i++ {
		h.Time = append(h.Time, strings.Replace(h.Time[i], "-28T", "-30T", 1))
		h.Temp = append(h.Temp, h.Temp[i])
		h.Rain = append(h.Rain, h.Rain[i])
		h.Chance = append(h.Chance, h.Chance[i])
	}
	raw, e := json.Marshal(v)
	must(t, e)
	offline := true
	client := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		switch r.URL.Host {
		case "api.open-meteo.com":
			return reply(200, "application/json", string(raw)), nil
		case "www.datos.gov.co":
			return reply(200, "application/json", string(fixture(t, "ideam"))), nil
		case "aviationweather.gov":
			if offline {
				return nil, errors.New("network")
			}
			return reply(200, "application/json", string(fixture(t, "metar"))), nil
		}
		return nil, errSchema
	})}
	for _, id := range []string{"metar", "ideam", "forecast", "metar"} {
		b := collect(t.Context(), client, id, func() time.Time { return frozen })
		result, e := s.commit(id, b, frozen, frozen)
		must(t, e)
		if id == "metar" && offline {
			if result["status"] != "ERROR" {
				t.Fatal(result)
			}
			offline = false
		} else if result["status"] != "OK" {
			t.Fatal(result)
		}
	}
	f, e := s.forecastView(frozen)
	must(t, e)
	if len(f.Hours) != 48 {
		t.Fatal(len(f.Hours))
	}
}
