package main

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type service struct {
	store *store
	mode  string
	clock func() time.Time
}

func init() {
	files, err := assets.ReadDir("web/landscapes")
	if err != nil {
		panic(err)
	}
	for _, f := range files {
		if !f.IsDir() && strings.HasSuffix(f.Name(), ".webp") {
			path := "/landscapes/" + f.Name()
			static[path] = [2]string{"web" + path, "image/webp"}
		}
	}
}

var static = map[string][2]string{
	"/landscape.js":               {"web/landscape.js", "text/javascript"},
	"/estimate.js":                {"web/estimate.js", "text/javascript"},
	"/radar.js":                   {"web/radar.js", "text/javascript"},
	"/popayan.geojson":            {"web/popayan.geojson", "application/geo+json"},
	"/vendor/leaflet.css":         {"web/vendor/leaflet.css", "text/css"},
	"/vendor/leaflet.js":          {"web/vendor/leaflet.js", "text/javascript"},
	"/vendor/LEAFLET-LICENSE.txt": {"web/vendor/LEAFLET-LICENSE.txt", "text/plain"},
	"/mascota.png":                {"web/mascota.png", "image/png"},
	"/mascotas.webp":              {"web/mascotas.webp", "image/webp"},
	"/vendor/fredoka.ttf":         {"web/vendor/fredoka.ttf", "font/ttf"},
	"/vendor/FREDOKA-OFL.txt":     {"web/vendor/FREDOKA-OFL.txt", "text/plain"},
	"/logo.svg":                   {"web/logo.svg", "image/svg+xml"},
	"/":                           {"web/index.html", "text/html"},
	"/app.js":                     {"web/app.js", "text/javascript"},
	"/style.css":                  {"web/style.css", "text/css"},
	"/andes.svg":                  {"web/andes.svg", "image/svg+xml"},
	"/openapi.json":               {"docs/openapi.json", "application/json"},
}

func response(w http.ResponseWriter, code int, obj object) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(obj); err != nil {
		slog.Warn("response_error", "error", err)
	}
}
func (a service) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	fail := func(code int, id, msg string) { response(w, code, object{"code": id, "message": msg}) }
	bad := func() { fail(400, "BAD_QUERY", "Revisa los parámetros de consulta.") }
	missing := func() { fail(404, "NOT_FOUND", "Recurso desconocido.") }
	if r.Method != "GET" {
		w.Header().Set("Allow", "GET")
		fail(405, "READ_ONLY", "Solo se permite GET.")
		return
	}
	path := r.URL.Path
	if len(r.RequestURI) > 512 || strings.HasPrefix(path, "//") || r.URL.IsAbs() {
		bad()
		return
	}
	if file, ok := static[path]; ok {
		data, err := assets.ReadFile(file[0])
		if err != nil {
			missing()
			return
		}
		if strings.HasPrefix(path, "/landscapes/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		if strings.HasPrefix(path, "/vendor/") || path == "/popayan.geojson" {
			w.Header().Set("Cache-Control", "public, max-age=86400")
		}
		contentType := file[1]
		if !strings.HasPrefix(contentType, "image/") && !strings.HasPrefix(contentType, "font/") {
			contentType += "; charset=utf-8"
		}
		w.Header().Set("Content-Type", contentType)
		w.Write(data)
		return
	}
	if path == "/healthz" {
		ok := a.store.healthy()
		code := 200
		if !ok {
			code = 503
		}
		response(w, code, object{"ok": ok, "mode": a.mode})
		return
	}
	if !strings.HasPrefix(path, "/api/v1/") {
		missing()
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(q) > 0 && !strings.HasSuffix(path, "/observations") {
		bad()
		return
	}
	a.store.consistent.RLock()
	defer a.store.consistent.RUnlock()
	now := a.clock()
	route := strings.TrimPrefix(path, "/api/v1/")
	data := object{}
	if route == "overview" {
		w.Header().Set("Vary", "X-Popayan-Sky")
		if r.Header.Get("X-Popayan-Sky") == "1" {
			data["sky"] = a.store.visibleSky(now)
		}
	}
	switch route {
	case "overview", "forecast", "sources", "stations":
		if route == "overview" || route == "stations" {
			list := []object{}
			for _, p := range catalog.Stations {
				var d object
				d, err = a.store.detail(p, now)
				if err != nil {
					break
				}
				list = append(list, d)
			}
			data["stations"] = list
		}
		if err == nil && (route == "overview" || route == "forecast") {
			data["forecast"], err = a.store.forecastView(now)
		}
		if err == nil && (route == "overview" || route == "sources") {
			data["sources"], err = a.store.sources(a.mode == "REPLAY")
		}
	default:
		parts := strings.Split(route, "/")
		if len(parts) < 2 || len(parts) > 3 || parts[0] != "stations" {
			missing()
			return
		}
		p, found := station(parts[1])
		if !found {
			missing()
			return
		}
		if len(parts) == 2 {
			data["station"], err = a.store.detail(p, now)
			break
		}
		if parts[2] != "observations" {
			missing()
			return
		}
		for key := range q {
			if key != "sensorId" && key != "hours" {
				bad()
				return
			}
		}
		if len(q["sensorId"]) != 1 || len(q["hours"]) > 1 {
			bad()
			return
		}
		hours := q.Get("hours")
		if !q.Has("hours") {
			hours = "24"
		}
		if hours != "24" && hours != "48" && hours != "168" {
			bad()
			return
		}
		v, ok := p.find(q.Get("sensorId"))
		if !ok {
			missing()
			return
		}
		n, _ := strconv.Atoi(hours)
		data, err = a.store.history(p, v, n, now)
	}
	if err != nil {
		slog.Error("read_error", "error", err)
		fail(503, "STORAGE", "Consulta no disponible.")
		return
	}
	data["mode"], data["asOf"] = a.mode, iso(now)
	response(w, 200, data)
}
