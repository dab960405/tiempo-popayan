package main

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestRadarCaptures(t *testing.T) {
	var expected map[string][]struct {
		Observed time.Time
		Pixels   int
	}
	b, e := os.ReadFile("testdata/expected.json")
	must(t, e)
	must(t, json.Unmarshal(b, &expected))
	for key, want := range expected {
		t.Run(key, func(t *testing.T) {
			dir := os.Getenv("RADAR_TEST_DIR")
			if dir == "" {
				if key[:9] != "captura_2" {
					t.Skip("define RADAR_TEST_DIR para la primera captura")
				}
				dir = "fixtures/radar"
			}
			product := key[10:]
			file := key
			if dir == "fixtures/radar" {
				file = product
			}
			gif, e := os.ReadFile(filepath.Join(dir, file+".gif"))
			must(t, e)
			i := 0
			f := fit.Products[product]
			err := walkGIF(t.Context(), gif, f, func(im *image.RGBA) error {
				mask := symbols(im, f)
				if mask.City[2] == 0 || mask.Antenna[0] == 0 {
					t.Errorf("missing marker %d %v", i, mask)
				}
				at, e := readTitle(im, f)
				if e != nil || !want[i].Observed.Equal(at) {
					t.Errorf("title %d: %v %v expected %v", i, at, e, want[i].Observed)
				}
				data, n, e := echoes(im, f)
				if e != nil || n != want[i].Pixels {
					t.Errorf("frame %d: %v got %d expected %d", i, e, n, want[i].Pixels)
				} else {
					_, e = png.Decode(bytes.NewReader(data))
					must(t, e)
				}
				i++
				return nil
			})
			must(t, err)
			if i != len(want) {
				t.Fatal(i)
			}
		})
	}
}
func TestMalformedRadar(t *testing.T) {
	f := fit.Products["munchique"]
	b, _ := assets.ReadFile("fixtures/radar/munchique.gif")
	for _, bad := range [][]byte{nil, []byte("html"), b[:20], b[:1024], append([]byte("GIF89a00000000"), b...)} {
		if walkGIF(context.Background(), bad, f, func(*image.RGBA) error { return nil }) == nil {
			t.Fatal("bad GIF accepted")
		}
	}
}

func TestRadarCalibrationRejectsMissingFeatures(t *testing.T) {
	f := fit.Products["munchique"]
	empty := image.NewRGBA(image.Rect(0, 0, f.Width, f.Height))
	if _, err := readTitle(empty, f); err != errTitle {
		t.Fatal("accepted blank title")
	}
	if err := checkGrid(empty, f); err != errGrid {
		t.Fatal("accepted missing grid")
	}
	b, _ := assets.ReadFile("fixtures/radar/munchique.gif")
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := decodeRadar(ctx, "munchique", b, time.Now()); err != context.Canceled {
		t.Fatal(err)
	}
}
