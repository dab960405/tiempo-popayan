package main

import (
	"embed"
	"encoding/json"
	"time"
)

//go:embed catalog.json schema.sql fixtures/*.json fixtures/radar web/* docs/openapi.json
var assets embed.FS

type object = map[string]any
type sensor struct {
	SensorID, Variable, Unit string
	Min, Max                 float64
	PeriodMinutes            *int
}
type point struct {
	ID, Name, SourceID  string
	Latitude, Longitude float64
	Sensors             []sensor
}
type provider struct {
	Name, URL, Note string
	IntervalMinutes int
	FreshMinutes    *int
}
type coordinates struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}
type registry struct {
	Stations []point
	Sources  map[string]provider
	Target   coordinates
}

var sourceIDs = []string{"metar", "ideam", "forecast"}
var catalog = func() registry {
	var c registry
	b, err := assets.ReadFile("catalog.json")
	if err != nil {
		panic(err)
	}
	if err = json.Unmarshal(b, &c); err != nil {
		panic(err)
	}
	for _, id := range sourceIDs {
		if c.Sources[id].IntervalMinutes <= 0 {
			panic("intervalo inválido")
		}
	}
	return c
}()

func station(id string) (point, bool) {
	for _, p := range catalog.Stations {
		if p.ID == id {
			return p, true
		}
	}
	return point{}, false
}
func (p point) find(key string) (sensor, bool) {
	for _, s := range p.Sensors {
		if s.SensorID == key {
			return s, true
		}
	}
	return sensor{}, false
}
func (s sensor) public() object {
	return object{"sensorId": s.SensorID, "variable": s.Variable, "unit": s.Unit, "periodMinutes": s.PeriodMinutes}
}
func iso(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }
func ptr[T any](v T) *T      { return &v }

type observation struct {
	Station, Sensor, Raw string
	At, ProviderReceived *string
	Value                float64
	QC                   *int
}
type forecastHour struct {
	Raw           string   `json:"rawTime"`
	Valid         string   `json:"validAt"`
	Temperature   *float64 `json:"temperature"`
	Precipitation *float64 `json:"precipitation"`
	Probability   *float64 `json:"probability"`
}
type prediction struct {
	Source    string            `json:"sourceId"`
	Requested coordinates       `json:"requested"`
	Grid      *coordinates      `json:"grid"`
	Issued    *string           `json:"issuedAt"`
	Received  *string           `json:"receivedAt"`
	Period    int               `json:"periodMinutes,omitempty"`
	Relation  string            `json:"periodRelation,omitempty"`
	Units     map[string]string `json:"units,omitempty"`
	Hours     []forecastHour    `json:"hours"`
	Status    string            `json:"status,omitempty"`
}
type batch struct {
	sky       *skyReport
	Rows      []observation
	Forecast  *prediction
	Rejected  int
	Truncated bool
	Failure   string
	Retry     time.Duration
}
