package main

import (
	"strings"
	"time"
)

// The descriptive part of the last SKPP batch lives in memory. It must
// match the temperature timestamp before the browser can use it.
type skyReport struct {
	Observed string `json:"observedAt"`
	Cover    string `json:"cover"`
	Weather  string `json:"weather"`
}

func (b *batch) rememberSky(at string, r object) {
	if b.sky != nil && at < b.sky.Observed {
		return
	}
	sky := skyReport{Observed: at}
	switch cover := str(r["cover"]); cover {
	case "SKC", "CLR", "FEW", "SCT", "BKN", "OVC":
		sky.Cover = cover
	}
	if wx := str(r["wxString"]); len(wx) <= 64 && strings.Trim(wx, "ABCDEFGHIJKLMNOPQRSTUVWXYZ +-") == "" {
		sky.Weather = strings.TrimSpace(wx)
	}
	// Conflicting reports at the same instant cannot determine a scene.
	if b.sky != nil && at == b.sky.Observed && *b.sky != sky {
		sky = skyReport{Observed: at}
	}
	b.sky = &sky
}

func (s *store) visibleSky(now time.Time) *skyReport {
	if s.sky == nil {
		return nil
	}
	t, err := time.Parse(time.RFC3339Nano, s.sky.Observed)
	if err != nil || t.After(now) || now.Sub(t) > time.Duration(*catalog.Sources["metar"].FreshMinutes)*time.Minute {
		return nil
	}
	return s.sky
}
