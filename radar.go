package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const radarBase = "https://bart.ideam.gov.co/ospa/gifs/Radar/"
const radarPath = "/api/v1/radar"

var radarKeys = []string{"munchique", "composite"}

type frame struct {
	Observed time.Time `json:"observedAt"`
	Raw      string    `json:"rawTime"`
	First    time.Time `json:"firstReceivedAt"`
	URL      string    `json:"url"`
	Pixels   int       `json:"pixels"`
	Symbols  occlusion `json:"symbols"`
}
type sequence struct {
	Frames    []frame   `json:"frames"`
	Received  time.Time `json:"receivedAt"`
	Processed time.Time `json:"processedAt"`
	Hash      string    `json:"sha256"`
	Original  string    `json:"original"`
	files     map[string][]byte
}
type product struct {
	current, previous *sequence
	attempt           time.Time
	cause             string
	etag, modified    string
	next              time.Time
	failures          int
	transfer          transferInfo
}
type radar struct {
	mu        sync.RWMutex
	items     map[string]*product
	mode, dir string
	minutes   int
	now       func() time.Time
}

func newRadar(mode, path string) *radar {
	minutes, _ := strconv.Atoi(os.Getenv("RADAR_MINUTES"))
	if minutes < 5 || minutes > 120 {
		minutes = 10
	}
	r := &radar{now: time.Now, mode: mode, dir: path + ".radar", items: map[string]*product{}, minutes: minutes}
	for _, k := range radarKeys {
		r.items[k] = &product{cause: "LOADING"}
	}
	return r
}

func decodeRadar(ctx context.Context, key string, b []byte, at time.Time) (*sequence, error) {
	f, ok := fit.Products[key]
	if !ok {
		return nil, errGIF
	}
	h := digest(b)
	prefix := radarPath + "/" + key + "/"
	s := &sequence{Received: at, Hash: h, Original: prefix + h + ".gif", files: map[string][]byte{}}
	s.files[s.Original] = b
	var last time.Time
	err := walkGIF(ctx, b, f, func(im *image.RGBA) error {
		observed, err := readTitle(im, f)
		if err != nil {
			return err
		}
		if observed.After(at) || at.Sub(observed) > 72*time.Hour || !observed.After(last) {
			return errClock
		}
		data, n, err := echoes(im, f)
		if err != nil {
			return err
		}
		url := prefix + digest(data) + ".png"
		s.Frames = append(s.Frames, frame{observed, observed.In(colombia).Format("2006/01/02 15:04 HLC"), at, url, n, symbols(im, f)})
		s.files[url] = data
		last = observed
		return nil
	})
	if err != nil {
		return nil, err
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if len(s.Frames) == 0 {
		return nil, errGIF
	}
	s.Processed = time.Now().UTC()
	return s, nil
}
func latest(s *sequence) time.Time { return s.Frames[len(s.Frames)-1].Observed }
func merge(s, old *sequence) error {
	if old == nil {
		return nil
	}
	if latest(s).Before(latest(old)) || s.Received.Before(old.Received) {
		return errClock
	}
	for i, x := range s.Frames {
		for _, y := range old.Frames {
			if x.Observed.Equal(y.Observed) {
				s.Frames[i].First = y.First
				break
			}
		}
	}
	return nil
}

// One bounded snapshot per product. Keep the original only and regenerate
// derived assets on restart to check all validation rules again.
type snapshot struct {
	Body                []byte
	Hash                string
	Received, Processed time.Time
	First               map[string]time.Time
}

func (r *radar) save(key string, s *sequence) error {
	if err := os.MkdirAll(r.dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(r.dir, ".incoming-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	v := snapshot{s.files[s.Original], s.Hash, s.Received, s.Processed, map[string]time.Time{}}
	for _, x := range s.Frames {
		v.First[x.Raw] = x.First
	}
	err = json.NewEncoder(f).Encode(v)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), filepath.Join(r.dir, key+".json"))
}
func (r *radar) restore(ctx context.Context, key string) (*sequence, error) {
	file, err := os.Open(filepath.Join(r.dir, key+".json"))
	if err != nil {
		return nil, err
	}
	defer file.Close()
	var v snapshot
	if json.NewDecoder(io.LimitReader(file, 18<<20)).Decode(&v) != nil || digest(v.Body) != v.Hash || v.Received.After(r.now()) || v.Processed.Before(v.Received) {
		return nil, errGIF
	}
	s, err := decodeRadar(ctx, key, v.Body, v.Received)
	if err != nil {
		return nil, err
	}
	for i, x := range s.Frames {
		if at := v.First[x.Raw]; !at.Before(x.Observed) && !at.After(s.Received) {
			s.Frames[i].First = at
		}
	}
	s.Processed = v.Processed
	return s, nil
}
func (r *radar) publish(key string, s *sequence, cause string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	p := r.items[key]
	if s != nil && s != p.current {
		p.previous, p.current = p.current, s
	}
	p.cause = cause
}
func (r *radar) poll(ctx context.Context, cl *http.Client, key string) (time.Duration, error) {
	p := r.items[key]
	r.mu.Lock()
	p.attempt = r.now().UTC()
	p.next = time.Time{}
	var info transferInfo
	defer func() { r.mu.Lock(); p.transfer = info; r.mu.Unlock() }()
	r.mu.Unlock()
	req, err := http.NewRequestWithContext(ctx, "GET", radarBase+fit.Products[key].File, nil)
	if err != nil {
		return 0, errGIF
	}
	req.Header.Set("Accept", "image/gif")
	req.Header.Set("User-Agent", "TiempoPopayan/0.3.4 (educational local client)")
	if p.etag != "" {
		req.Header.Set("If-None-Match", p.etag)
	}
	if p.modified != "" {
		req.Header.Set("If-Modified-Since", p.modified)
	}
	res, err := cl.Do(req)
	if err != nil {
		return 0, connectionError(err)
	}
	defer res.Body.Close()
	typ, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type"))
	info = getInfo(res, typ)
	if res.StatusCode == 304 && p.current != nil {
		r.publish(key, nil, "")
		return 0, nil
	}
	if res.StatusCode != 200 {
		return retryAfter(res.Header.Get("Retry-After"), r.now()), fmt.Errorf("HTTP_%d", res.StatusCode)
	}
	if res.ContentLength > maxGIF {
		return 0, errSize
	}
	// Some servers send a generic binary type. A complete GIF must still
	// pass structural, title, clock, palette and grid checks before publication.
	if typ != "image/gif" && typ != "application/octet-stream" && res.Header.Get("Content-Type") != "" {
		return 0, errType
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, maxGIF+1))
	info.Read = len(b)
	if err != nil {
		return 0, bodyFailure(err)
	}
	if len(b) > maxGIF {
		return 0, errSize
	}
	if res.ContentLength >= 0 && int64(len(b)) != res.ContentLength {
		return 0, errLength
	}
	now := r.now().UTC()
	if p.current == nil || digest(b) != p.current.Hash {
		s, err := decodeRadar(ctx, key, b, now)
		if err != nil {
			return 0, err
		}
		s.Processed = r.now().UTC()
		if err = merge(s, p.current); err != nil {
			return 0, err
		}
		cause := ""
		if err = r.save(key, s); err != nil {
			cause = "CACHE"
			slog.Warn("radar_cache", "product", key)
		}
		r.publish(key, s, cause)
	} else {
		r.publish(key, nil, "")
	}
	p.etag, p.modified = res.Header.Get("ETag"), res.Header.Get("Last-Modified")
	return 0, nil
}
func (r *radar) run(ctx context.Context) {
	for _, key := range radarKeys {
		if ctx.Err() != nil {
			return
		}
		if r.mode == "REPLAY" {
			b, _ := assets.ReadFile("fixtures/radar/" + key + ".gif")
			// HTTP Date of capture 2. No attempt to synchronize this with the core replay.
			at := time.Date(2026, 12, 29, 20, 5, 20, 0, time.UTC)
			s, e := decodeRadar(ctx, key, b, at)
			if e != nil {
				r.publish(key, nil, "ARCHIVE")
			} else {
				r.publish(key, s, "")
			}
		} else if s, e := r.restore(ctx, key); e == nil {
			r.publish(key, s, "RESTORED")
		} else if !os.IsNotExist(e) {
			slog.Warn("radar_restore", "product", key)
		}
	}
	if r.mode == "REPLAY" {
		return
	}
	if os.Getenv("RADAR_DISABLED") == "1" {
		for _, k := range radarKeys {
			r.publish(k, nil, "DISABLED")
		}
		return
	}
	client := &http.Client{Timeout: 25 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	next := map[string]time.Time{}

	for ctx.Err() == nil {
		for _, key := range radarKeys {
			if time.Now().Before(next[key]) || ctx.Err() != nil {
				continue
			}
			period := r.interval(key)
			job, cancel := context.WithTimeout(ctx, 50*time.Second)
			retry, err := r.poll(job, client, key)
			cancel()
			r.mu.Lock()
			p := r.items[key]
			if err != nil {
				p.cause = err.Error()
				if err == context.DeadlineExceeded || err == context.Canceled {
					p.cause = "TIMEOUT"
				}
				p.failures++
				period = retryDelay(period, p.failures, p.cause, retry)
			} else {
				p.failures = 0
			}
			next[key] = r.now().UTC().Add(period)
			p.next = next[key]
			cause, info := p.cause, p.transfer
			r.mu.Unlock()
			if err != nil {
				slog.Warn("radar_attempt", "product", key, "cause", cause, "retrySeconds", period.Seconds(), "transfer", info)
			} else {
				slog.Info("radar_ok", "product", key, "next", next[key])
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(min(time.Until(next["munchique"]), time.Until(next["composite"]))):
		}
	}
}
func (r *radar) manifest(now time.Time) object {
	r.mu.RLock()
	defer r.mu.RUnlock()
	list := map[string]object{}
	for _, key := range radarKeys {
		p := r.items[key]
		s := p.current
		status := radarStatus(s, r.mode, now)
		period := int(r.interval(key) / time.Minute)
		var scheduled any
		if !p.next.IsZero() {
			scheduled = p.next
		}
		var attempt any
		if !p.attempt.IsZero() {
			attempt = p.attempt
		}
		list[key] = object{"nextAttempt": scheduled, "failures": p.failures, "transfer": p.transfer, "sequence": s, "status": status, "bounds": fit.Products[key].Bounds, "source": radarBase + fit.Products[key].File, "attemptAt": attempt, "cause": p.cause, "intervalMinutes": period}
	}
	return object{"preferred": r.preferred(now), "checkedAt": now.UTC(), "mode": r.mode, "products": list, "experimental": true}
}
func (r *radar) handler(core http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		path := q.URL.Path
		if path != radarPath && !strings.HasPrefix(path, radarPath+"/") {
			core.ServeHTTP(w, q)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		if q.Method != "GET" {
			w.Header().Set("Allow", "GET")
			response(w, 405, object{"code": "READ_ONLY"})
			return
		}
		if q.URL.RawQuery != "" || q.URL.IsAbs() || len(q.RequestURI) > 180 {
			response(w, 400, object{"code": "BAD_QUERY"})
			return
		}
		if path == radarPath {
			response(w, 200, r.manifest(time.Now()))
			return
		}
		var b []byte
		r.mu.RLock()
		for _, p := range r.items {
			for _, s := range []*sequence{p.current, p.previous} {
				if s != nil && s.files[path] != nil {
					b = s.files[path]
				}
			}
		}
		r.mu.RUnlock()
		if len(b) == 0 {
			response(w, 404, object{"code": "NOT_FOUND"})
			return
		}
		mime := "image/png"
		if strings.HasSuffix(path, ".gif") {
			mime = "image/gif"
		}
		w.Header().Set("Content-Type", mime)
		w.Header().Set("Cache-Control", "private, max-age=86400, immutable")
		w.Header().Set("ETag", "\""+strings.Split(filepath.Base(path), ".")[0]+"\"")
		http.ServeContent(w, q, path, time.Time{}, bytes.NewReader(b))
	})
}
