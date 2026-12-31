package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const maxBytes = 2 << 20

func address(id string, offset int) string {
	switch id {
	case "metar":
		return "https://aviationweather.gov/api/data/metar?ids=SKPP&format=json&hours=12"
	case "forecast":
		return fmt.Sprintf("https://api.open-meteo.com/v1/forecast?latitude=%g&longitude=%g&hourly=temperature_2m,precipitation_probability,precipitation&forecast_days=3&timezone=America%%2FBogota", catalog.Target.Latitude, catalog.Target.Longitude)
	case "ideam":
		codes := []string{}
		for _, p := range catalog.Stations {
			if p.SourceID == "ideam" {
				codes = append(codes, "'"+p.ID+"'")
			}
		}
		q := url.Values{"$where": {"codigoestacion in (" + strings.Join(codes, ",") + ")"}, "$order": {"fechaobservacion DESC,codigoestacion,codigosensor,:id"}, "$limit": {"1000"}, "$offset": {strconv.Itoa(offset)}}
		return "https://www.datos.gov.co/resource/57sv-p2fu.json?" + q.Encode()
	}
	return ""
}
func retryAfter(raw string, now time.Time) time.Duration {
	if n, e := strconv.ParseUint(raw, 10, 32); e == nil {
		return time.Duration(n) * time.Second
	}
	if t, e := http.ParseTime(raw); e == nil && t.After(now) {
		return t.Sub(now)
	}
	return 0
}

func connectionError(err error) error {
	if errors.Is(err, context.DeadlineExceeded) {
		return errors.New("TIMEOUT")
	}
	return errors.New("NETWORK")
}
func fetch(ctx context.Context, client *http.Client, id string, offset int) ([]byte, time.Duration, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address(id, offset), nil)
	if err != nil {
		return nil, 0, errSchema
	}
	req.Header.Set("User-Agent", "TiempoPopayan/0.3 (educational local client)")
	req.Header.Set("Accept", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return nil, 0, connectionError(err)
	}
	defer res.Body.Close()
	if id == "metar" && res.StatusCode == 204 {
		return []byte("[]"), 0, nil
	}
	if res.StatusCode != 200 {
		return nil, retryAfter(res.Header.Get("Retry-After"), time.Now()), fmt.Errorf("HTTP_%d", res.StatusCode)
	}
	ct, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type"))
	if ct != "application/json" && !(strings.HasPrefix(ct, "application/") && strings.HasSuffix(ct, "+json")) {
		return nil, 0, errors.New("CONTENT_TYPE")
	}
	if res.ContentLength > maxBytes {
		return nil, 0, errors.New("SIZE")
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, maxBytes+1))
	if err != nil {
		return nil, 0, connectionError(err)
	}
	if len(body) > maxBytes {
		return nil, 0, errors.New("SIZE")
	}
	if !json.Valid(body) {
		return nil, 0, errors.New("INVALID_JSON")
	}
	return body, 0, nil
}

func collect(ctx context.Context, client *http.Client, id string, clock func() time.Time) batch {
	records := []json.RawMessage{}
	for page := 0; page < 4; page++ {
		body, delay, err := fetch(ctx, client, id, page*1000)
		if err != nil {
			return batch{Failure: err.Error(), Retry: delay}
		}
		if id == "forecast" {
			b, err := forecast(body, clock(), 72)
			if err != nil {
				return batch{Failure: err.Error()}
			}
			return b
		}
		var items []json.RawMessage
		if json.Unmarshal(body, &items) != nil || items == nil || len(items) > 1000 {
			return batch{Failure: "SCHEMA"}
		}
		records = append(records, items...)
		if id != "ideam" || len(items) < 1000 {
			break
		}
	}
	b, err := observations(id, records, clock())
	if err != nil {
		return batch{Failure: err.Error()}
	}
	b.Truncated = len(records) == 4000
	return b
}

func (s *store) run(ctx context.Context, client *http.Client, id string) {
	interval := time.Duration(catalog.Sources[id].IntervalMinutes) * time.Minute
	var due time.Time
	if old, err := state(s, id); err == nil {
		due, _ = time.Parse(time.RFC3339Nano, str(old["nextAttempt"]))
	}
	for ctx.Err() == nil {
		if delay := time.Until(due); delay > 0 {
			select {
			case <-ctx.Done():
				return
			case <-time.After(delay):
			}
		}
		started := time.Now()
		cycle, cancel := context.WithTimeout(ctx, 50*time.Second)
		b := collect(cycle, client, id, time.Now)
		cancel()
		if ctx.Err() != nil {
			return
		}
		now := time.Now()
		due = now.Add(max(interval, b.Retry))
		info, err := s.commit(id, b, started, now)
		if err != nil {
			slog.Error("storage_error", "source", id, "error", err)
			continue
		}
		slog.Info("sync", "source", id, "result", info)
	}
}

func replay(s *store) (time.Time, error) {
	raw, err := assets.ReadFile("fixtures/origin.json")
	if err != nil {
		return time.Time{}, err
	}
	var origin map[string]struct{ ReceivedAt time.Time }
	if err = json.Unmarshal(raw, &origin); err != nil {
		return time.Time{}, err
	}
	var fixed time.Time
	for _, id := range sourceIDs {
		now := origin[id].ReceivedAt
		if now.After(fixed) {
			fixed = now
		}
		data, err := assets.ReadFile("fixtures/" + id + ".json")
		if err != nil {
			return fixed, err
		}
		var b batch
		if id == "forecast" {
			b, err = forecast(data, now, 48)
		} else {
			var records []json.RawMessage
			if err = json.Unmarshal(data, &records); err == nil {
				b, err = observations(id, records, now)
			}
		}
		if err != nil {
			return fixed, fmt.Errorf("%s: %w", id, err)
		}
		if _, err = s.commit(id, b, now, now); err != nil {
			return fixed, err
		}
	}
	return fixed, nil
}
