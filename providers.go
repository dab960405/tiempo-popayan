package main

import (
	"encoding/json"
	"errors"
	"math"
	"strconv"
	"strings"
	"time"
)

var errSchema = errors.New("SCHEMA")

func decimal(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case string:
		if n == "" || strings.Trim(n, "0123456789.-") != "" {
			return 0, false
		}
		f, err := strconv.ParseFloat(n, 64)
		return f, err == nil && !math.IsNaN(f) && !math.IsInf(f, 0)
	}
	return 0, false
}
func str(v any) string { s, _ := v.(string); return s }

func parseIDEAM(r object) (observation, bool) {
	p, ok := station(str(r["codigoestacion"]))
	if !ok || p.SourceID != "ideam" || r["municipio"] != "Popayán" || r["departamento"] != "Cauca" {
		return observation{}, false
	}
	s, ok := p.find(str(r["codigosensor"]))
	if !ok || r["unidadmedida"] != s.Unit || r["descripcionsensor"] != s.Variable {
		return observation{}, false
	}
	v, vok := decimal(r["valorobservado"])
	lat, lok := decimal(r["latitud"])
	lon, ook := decimal(r["longitud"])
	if !vok || !lok || !ook || v < s.Min || v > s.Max || math.Abs(lat-p.Latitude) > .005 || math.Abs(lon-p.Longitude) > .005 {
		return observation{}, false
	}
	raw := str(r["fechaobservacion"])
	// Validate calendar fields only. Never assign a timezone to a floating timestamp.
	const layout = "2006-01-02T15:04:05.000"
	if t, err := time.Parse(layout, raw); err != nil || t.Format(layout) != raw {
		return observation{}, false
	}
	return observation{Station: p.ID, Sensor: s.SensorID, Raw: raw, Value: v}, true
}

func addMETAR(b *batch, r object, now time.Time) {
	sec, ok := r["obsTime"].(float64)
	if !ok || sec != math.Trunc(sec) || sec < 946684800 || sec > float64(now.Unix()) || r["icaoId"] != "SKPP" || (r["metarType"] != "METAR" && r["metarType"] != "SPECI") {
		b.Rejected++
		return
	}
	base := observation{Station: "SKPP", Raw: strconv.FormatInt(int64(sec), 10), At: ptr(iso(time.Unix(int64(sec), 0)))}
	if t, err := time.Parse(time.RFC3339Nano, str(r["receiptTime"])); err == nil {
		base.ProviderReceived = ptr(iso(t))
	}
	if q, ok := r["qcField"].(float64); ok && q == math.Trunc(q) && math.Abs(q) < 1<<53 {
		base.QC = ptr(int(q))
	}
	p, _ := station("SKPP")
	before := len(b.Rows)
	for _, s := range p.Sensors {
		if r[s.SensorID] == nil {
			continue
		}
		v, ok := r[s.SensorID].(float64)
		if !ok || v < s.Min || v > s.Max {
			b.Rejected++
			continue
		}
		o := base
		o.Sensor = s.SensorID
		o.Value = v
		b.Rows = append(b.Rows, o)
	}
	if len(b.Rows) > before {
		b.rememberSky(*base.At, r)
	} else {
		b.Rejected++
	}
}

func observations(id string, records []json.RawMessage, now time.Time) (batch, error) {
	var b batch
	if records == nil || (id != "ideam" && id != "metar") {
		return b, errSchema
	}
	for _, raw := range records {
		var r object
		if json.Unmarshal(raw, &r) != nil {
			b.Rejected++
			continue
		}
		if id == "metar" {
			addMETAR(&b, r, now)
			continue
		}
		if o, valid := parseIDEAM(r); valid {
			b.Rows = append(b.Rows, o)
		} else {
			b.Rejected++
		}
	}
	if len(records) > 0 && len(b.Rows) == 0 {
		return b, errors.New("NO_VALID_ROWS")
	}
	return b, nil
}

type forecastPayload struct {
	Latitude, Longitude float64
	Timezone            string
	Offset              int               `json:"utc_offset_seconds"`
	Units               map[string]string `json:"hourly_units"`
	Hourly              struct {
		Time   []string
		Temp   []*float64 `json:"temperature_2m"`
		Rain   []*float64 `json:"precipitation"`
		Chance []*float64 `json:"precipitation_probability"`
	}
}

func inRange(v *float64, lo, hi float64) bool { return v == nil || (*v >= lo && *v <= hi) }
func forecast(data []byte, now time.Time, expected int) (batch, error) {
	var v forecastPayload
	if json.Unmarshal(data, &v) != nil || v.Timezone != "America/Bogota" || v.Offset != -18000 {
		return batch{}, errSchema
	}
	if math.Abs(v.Latitude-catalog.Target.Latitude) > .25 || math.Abs(v.Longitude-catalog.Target.Longitude) > .25 {
		return batch{}, errors.New("COORDINATES")
	}
	u, h := v.Units, v.Hourly
	if u["time"] != "iso8601" || u["precipitation"] != "mm" || u["precipitation_probability"] != "%" || u["temperature_2m"] != "°C" {
		return batch{}, errors.New("UNITS")
	}
	if len(h.Time) != expected || len(h.Temp) != expected || len(h.Rain) != expected || len(h.Chance) != expected {
		return batch{}, errors.New("HORIZON")
	}
	f := prediction{Source: "forecast", Requested: catalog.Target, Grid: &coordinates{v.Latitude, v.Longitude}, Received: ptr(iso(now)), Period: 60, Relation: "PRECEDING", Units: map[string]string{"temperature": "°C", "precipitation": "mm", "probability": "%"}}
	var prev time.Time
	var temp, rain, chance bool
	missing := 0
	for i, raw := range h.Time {
		t, err := time.Parse("2006-01-02T15:04-07:00", raw+"-05:00")
		if err != nil || t.Minute() != 0 || (i == 0 && (t.After(now) || now.Sub(t) >= 24*time.Hour)) || (i > 0 && t.Sub(prev) != time.Hour) {
			return batch{}, errors.New("HORIZON")
		}
		prev = t
		a, b, c := h.Temp[i], h.Rain[i], h.Chance[i]
		if !inRange(a, -60, 65) || !inRange(b, 0, 1000) || !inRange(c, 0, 100) {
			return batch{}, errors.New("RANGE")
		}
		if !t.After(now) || len(f.Hours) >= 48 {
			continue
		}
		temp = temp || a != nil
		rain = rain || b != nil
		chance = chance || c != nil
		if a == nil || b == nil || c == nil {
			missing++
		}
		f.Hours = append(f.Hours, forecastHour{raw, iso(t), a, b, c})
	}
	if !temp || !rain || !chance {
		return batch{}, errors.New("EMPTY_FORECAST")
	}
	return batch{Forecast: &f, Rejected: missing}, nil
}
