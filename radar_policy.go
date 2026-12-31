package main

import (
	"context"
	"errors"
	"image"
	"io"
	"net/http"
	"strings"
	"time"
)

// Coordinates in the projected crop, never a physical radius of radar coverage.
// A zero radius or zero triangle means the corresponding symbol was not confirmed.
type occlusion struct {
	Size    [2]int     `json:"size"`
	City    [3]float64 `json:"city"`
	Antenna [6]int     `json:"antenna"`
}

func symbols(im *image.RGBA, f radarFit) occlusion {
	out := occlusion{Size: [2]int{f.Crop[2] - f.Crop[0], f.Crop[3] - f.Crop[1]}}
	x, y, r, tx, ty, h := 150, 155, 5, 63, 127, 20
	if f.Width == 3845 {
		x, y, r, tx, ty, h = 92, 94, 17, 39, 62, 36
	}
	dark := func(x, y int) bool {
		c := im.RGBAAt(f.Crop[0]+x, f.Crop[1]+y)
		return c.A == 255 && max(c.R, c.G, c.B) < 60
	}
	// Require both the pale disk and four points on the black rim in this frame.
	ring := true
	for _, d := range [][2]int{{1, 0}, {0, 1}, {-1, 0}, {0, -1}} {
		c := im.RGBAAt(f.Crop[0]+x+d[0]*(r/2), f.Crop[1]+y+d[1]*(r/2))
		if !dark(x+d[0]*r, y+d[1]*r) || min(c.R, c.G, c.B) < 225 {
			ring = false
		}
	}
	if ring {
		out.City = [3]float64{float64(x) + .5, float64(y) + .5, float64(r) + .5}
	}
	// Check the solid triangle near its tip, midpoint and base, including
	// a point outside each sloping side to reject a solid black rectangle.
	triangle := true
	for _, dy := range []int{2, h / 2, h - 2} {
		half := dy / 2
		for _, side := range []int{-1, 1} {
			if !dark(tx+side*max(0, half-2), ty+dy) || dark(tx+side*(half+3), ty+dy) {
				triangle = false
			}
		}
	}
	if triangle {
		out.Antenna = [6]int{tx, ty, tx - h/2, ty + h, tx + h/2, ty + h}
	}
	return out
}

var (
	errSignature  = errors.New("GIF_SIGNATURE")
	errDimensions = errors.New("GIF_DIMENSIONS")
	errLimit      = errors.New("GIF_LIMIT")
	errTruncated  = errors.New("GIF_TRUNCATED")
	errDisposal   = errors.New("GIF_DISPOSAL")
	errFrame      = errors.New("GIF_FRAME")
	errDecode     = errors.New("GIF_DECODE")
	errTrailer    = errors.New("GIF_TRAILER")
	errType       = errors.New("RADAR_MIME")
	errSize       = errors.New("RADAR_SIZE")
	errRead       = errors.New("RADAR_READ")
	errLength     = errors.New("RADAR_LENGTH")
)

func bodyFailure(e error) error {
	if errors.Is(e, context.DeadlineExceeded) {
		return errors.New("TIMEOUT")
	}
	if errors.Is(e, io.ErrUnexpectedEOF) {
		return errLength
	}
	return errRead
}

// A transient failure gets one early retry per streak. Never shorten
// upstream throttling or use a client page refresh to trigger a download.
func retryDelay(period time.Duration, failures int, cause string, after time.Duration) time.Duration {
	delay := period << min(max(0, failures-2), 2)
	if failures == 1 {
		switch cause {
		case "NETWORK", "TIMEOUT", "HTTP_408", "HTTP_500", "HTTP_502", "HTTP_503", "HTTP_504",
			"GIF_TRUNCATED", "GIF_DECODE", "GIF_TRAILER", "GIF_SIGNATURE", "RADAR_MIME", "RADAR_LENGTH", "RADAR_READ":
			delay = min(period, 90*time.Second)
		}
	}
	return max(delay, after)
}

func (r *radar) interval(key string) time.Duration {
	period := time.Duration(r.minutes) * time.Minute
	if key == "composite" {
		period *= 2
	}
	return period
}

func radarStatus(s *sequence, mode string, now time.Time) string {
	if s == nil || len(s.Frames) == 0 {
		return "NO_DATA"
	}
	if mode == "REPLAY" {
		return "ARCHIVE"
	}
	if age := now.Sub(latest(s)); age >= 0 && age < 30*time.Minute {
		return "FRESH"
	}
	return "STALE"
}

// Caller holds the manifest read lock. Prefer local resolution when fresh.
// Fall back to the newest retained sequence only with an explicit stale status.
func (r *radar) preferred(now time.Time) string {
	chosen := ""
	for _, key := range radarKeys {
		s := r.items[key].current
		switch radarStatus(s, r.mode, now) {
		case "FRESH", "ARCHIVE":
			return key
		case "STALE":
			if !latest(s).After(now) && (chosen == "" || latest(s).After(latest(r.items[chosen].current))) {
				chosen = key
			}
		}
	}
	return chosen
}

type transferInfo struct {
	HTTP     int    `json:"httpStatus"`
	Type     string `json:"mediaType"`
	Expected int64  `json:"expectedBytes"`
	Read     int    `json:"receivedBytes"`
}

func getInfo(res *http.Response, typ string) transferInfo {
	if len(typ) > 80 || strings.ContainsAny(typ, "\r\n") {
		typ = ""
	}
	return transferInfo{HTTP: res.StatusCode, Type: typ, Expected: res.ContentLength}
}
