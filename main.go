package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"sync"
	"syscall"
	"time"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := start(); err != nil {
		slog.Error("startup", "error", err)
		os.Exit(1)
	}
}
func start() error {
	archive := flag.Bool("replay", false, "Reproducción histórica con reloj fijo en memoria")
	copyTo := flag.String("backup", "", "Guardar copia SQLite consistente en un archivo nuevo")
	health := flag.Bool("health", false, "Comprobar /healthz y terminar")
	check := flag.Bool("check-live", false, "Consultar el estado de la ingesta en vivo y terminar")
	flag.Parse()
	if flag.NArg() > 0 {
		return errors.New("argumentos inesperados")
	}
	path := os.Getenv("DB_PATH")
	if path == "" {
		path = "data/tiempo.sqlite"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8787"
		if *archive {
			port = "8788"
		}
	}
	n, err := strconv.Atoi(port)
	if err != nil || n < 1 || n > 65535 {
		return errors.New("PORT inválido")
	}
	base := "http://127.0.0.1:" + port
	if *health || *check {
		return probe(base, *check)
	}
	if *copyTo != "" {
		return backup(path, *copyTo)
	}
	if *archive {
		path = ":memory:"
	}
	s, err := openStore(path)
	if err != nil {
		return err
	}
	defer s.Close()
	app := service{store: s, mode: "LIVE", clock: time.Now}
	if *archive {
		fixed, err := replay(s)
		if err != nil {
			return err
		}
		app.mode = "REPLAY"
		app.clock = func() time.Time { return fixed }
	}
	host := "127.0.0.1"
	if os.Getenv("IN_CONTAINER") == "1" {
		host = "0.0.0.0"
	}
	ln, err := net.Listen("tcp", net.JoinHostPort(host, port))
	if err != nil {
		return err
	}
	radarService := newRadar(app.mode, path)
	server := &http.Server{Handler: radarService.handler(app), ReadHeaderTimeout: 8 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 8192}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var tasks sync.WaitGroup
	tasks.Go(func() { radarService.run(ctx) })
	if !*archive {
		client := &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
		for _, id := range sourceIDs {
			tasks.Go(func() { s.run(ctx, client, id) })
		}
	}
	slog.Info("listening", "url", base, "mode", app.mode)
	done := make(chan error, 1)
	go func() { done <- server.Serve(ln) }()
	select {
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		err = server.Shutdown(shutdown)
		if err != nil {
			server.Close()
		}
	case err = <-done:
		stop()
	}
	tasks.Wait()
	return err
}
func probe(base string, live bool) error {
	path := "/healthz"
	if live {
		path = "/api/v1/overview"
	}
	client := http.Client{Timeout: 5 * time.Second}
	res, err := client.Get(base + path)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return errors.New(res.Status)
	}
	var body struct {
		OK       bool
		Mode     string
		Sources  []object
		Forecast prediction
		Stations []struct {
			ID      string
			Sensors []struct {
				SensorID string
				Latest   *struct {
					Value  *float64
					Status string
				}
			}
		}
	}
	if err = json.NewDecoder(res.Body).Decode(&body); err != nil {
		return err
	}
	if !live && body.OK {
		return nil
	}
	if !live || body.Mode != "LIVE" {
		return errors.New("modo no disponible")
	}
	pass := len(body.Sources) == len(sourceIDs) &&
		body.Forecast.Status == "FRESH" &&
		len(body.Forecast.Hours) > 0

	seen := map[string]bool{}
	for _, s := range body.Sources {
		fmt.Println(s["id"], s["status"], s["cause"], s["accepted"], s["lastData"])

		id, _ := s["id"].(string)
		accepted, ok := s["accepted"].(float64)
		_, known := catalog.Sources[id]

		if !known || seen[id] || s["status"] != "OK" || !ok || accepted <= 0 {
			pass = false
		}
		seen[id] = true
	}

	metarFresh := false
	for _, p := range body.Stations {
		if p.ID != "SKPP" {
			continue
		}
		for _, s := range p.Sensors {
			if s.SensorID == "temp" && s.Latest != nil &&
				s.Latest.Value != nil && s.Latest.Status == "FRESH" {
				metarFresh = true
			}
		}
	}

	fmt.Println("Temperatura METAR reciente:", metarFresh)
	fmt.Println("Pronostico:", body.Forecast.Status,
		"Horas disponibles:", len(body.Forecast.Hours))
	fmt.Println("IDEAM: frescura temporal no verificable")

	if !pass || !metarFresh {
		return errors.New("ingesta incompleta o datos desactualizados")
	}
	return nil
}
