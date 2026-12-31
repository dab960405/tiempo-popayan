package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/draw"
	"image/gif"
	"image/png"
	"math"
	"math/bits"
	"strings"
	"time"
)

// Parameters from the first pilot only. No times or cadence are encoded by this model.
type radarFit struct {
	Width, Height, Top, Bottom int
	File                       string
	Bounds                     [2][2]float64
	Area, Crop                 [4]int
	Legend                     [3]int
	Grid                       [2][]int
	Slope, Intercept           float64
	Title                      [][]byte
}

var fit struct {
	Products map[string]radarFit
	Glyphs   map[string][][]byte
}

func init() {
	b, err := assets.ReadFile("fixtures/radar/fit.json")
	if err != nil || json.Unmarshal(b, &fit) != nil || len(fit.Glyphs) != 10 {
		panic("calibración de radar inválida")
	}
}

const maxGIF = 12 << 20

var errGIF = errors.New("RADAR_FORMAT")
var errTitle = errors.New("RADAR_TITLE")
var errGrid = errors.New("RADAR_GRID")
var errClock = errors.New("RADAR_TIME")
var colombia = time.FixedZone("HLC", -5*3600)

func digest(b []byte) string { return fmt.Sprintf("%x", sha256.Sum256(b)) }

// Split full and delta frames before decompression. Decode one paletted frame at
// a time instead of allocating a multi-hundred-MB GIF. Only accept retain disposal.
func walkGIF(ctx context.Context, b []byte, f radarFit, visit func(*image.RGBA) error) error {
	if len(b) > maxGIF {
		return errSize
	}
	if len(b) < 6 || (string(b[:6]) != "GIF89a" && string(b[:6]) != "GIF87a") {
		return errSignature
	}
	if len(b) < 14 {
		return errTruncated
	}
	word := func(i int) int { return int(binary.LittleEndian.Uint16(b[i:])) }
	if word(6) != f.Width || word(8) != f.Height {
		return errDimensions
	}
	palette := func(flag byte) int {
		if flag&128 == 0 {
			return 0
		}
		return 6 << int(flag&7)
	}
	header := 13 + palette(b[10])
	pos, start, count, pixels := header, header, 0, 0
	var canvas *image.RGBA
	for pos < len(b) {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		kind := b[pos]
		pos++
		switch kind {
		case 0x3b:
			if pos == len(b) && count > 0 {
				return nil
			}
			return errTrailer
		case 0x21:
			if pos+2 >= len(b) {
				return errTruncated
			}
			if b[pos] == 0xf9 && (b[pos+1] != 4 || (b[pos+2]>>2)&7 > 1) {
				return errDisposal
			}
			pos++
		case 0x2c:
			if pos+9 >= len(b) {
				return errTruncated
			}
			x, y, w, h := word(pos), word(pos+2), word(pos+4), word(pos+6)
			if count >= 24 {
				return errLimit
			}
			if w == 0 || h == 0 || x+w > f.Width || y+h > f.Height || (count == 0 && (w != f.Width || h != f.Height)) {
				return errFrame
			}
			pixels += w * h
			if pixels > 290000000 {
				return errLimit
			}
			pos += 10 + palette(b[pos+8])
		default:
			return errGIF
		}
		for {
			if pos >= len(b) {
				return errTruncated
			}
			n := int(b[pos])
			pos += n + 1
			if n == 0 {
				break
			}
		}
		if kind != 0x2c {
			continue
		}
		single := make([]byte, 0, header+pos-start+1)
		single = append(single, b[:header]...)
		single = append(single, b[start:pos]...)
		single = append(single, 0x3b)
		im, err := gif.Decode(bytes.NewReader(single))
		if err != nil {
			return errDecode
		}
		if canvas == nil {
			canvas = image.NewRGBA(image.Rect(0, 0, f.Width, f.Height))
		}
		draw.Draw(canvas, im.Bounds(), im, im.Bounds().Min, draw.Over)
		if err := visit(canvas); err != nil {
			return err
		}
		start = pos
		count++
	}
	return errTruncated
}

func delta(a, b []byte) int {
	n := 0
	for i, c := range a {
		n += bits.OnesCount8(c ^ b[i])
	}
	return n
}

// Segment connected column runs of the monochrome title and sample each
// bounding rectangle at 16 by 24. Match static text, separators and HLC too.
func readTitle(im *image.RGBA, f radarFit) (time.Time, error) {
	dark := func(x, y int) bool { c := im.RGBAAt(x, y); return max(c.R, c.G, c.B) < 110 }
	var letters [][]byte
	start, top, end := -1, f.Bottom, 0
	for x := 0; x <= f.Width; x++ {
		ink := false
		if x < f.Width {
			for y := f.Top; y < f.Bottom; y++ {
				if dark(x, y) {
					ink = true
					top = min(top, y)
					end = max(end, y+1)
				}
			}
		}
		if ink {
			if start < 0 {
				start = x
			}
			continue
		}
		if start < 0 {
			continue
		}
		mask := make([]byte, 48)
		for i := range 384 {
			if dark(start+(2*(i%16)+1)*(x-start)/32, top+(2*(i/16)+1)*(end-top)/48) {
				mask[i/8] |= 128 >> (i % 8)
			}
		}
		letters = append(letters, mask)
		start, top, end = -1, f.Bottom, 0
	}
	if len(letters) != len(f.Title) {
		return time.Time{}, errTitle
	}
	var digits strings.Builder
	for i, g := range letters {
		j := i - len(letters) + 18
		if j < 0 || j >= 15 || j == 4 || j == 7 || j == 12 {
			if delta(g, f.Title[i]) > 40 {
				return time.Time{}, errTitle
			}
			continue
		}
		best, second, char := 385, 385, ""
		for c, templates := range fit.Glyphs {
			score := 385
			for _, t := range templates {
				score = min(score, delta(g, t))
			}
			if score < best {
				best, second, char = score, best, c
			} else {
				second = min(second, score)
			}
		}
		if best > 70 || second-best < 10 {
			return time.Time{}, errTitle
		}
		digits.WriteString(char)
	}
	t, err := time.ParseInLocation("200601021504", digits.String(), colombia)
	if err != nil {
		return time.Time{}, errClock
	}
	return t.UTC(), nil
}

func absInt(n int) int { return max(n, -n) }
func checkGrid(im *image.RGBA, f radarFit) error {
	for axis, points := range f.Grid {
		step, offset := 4, im.Stride
		if axis == 1 {
			step, offset = offset, step
		}
		for _, ref := range points {
			peak, at := -1, 0
			for p := ref - 11; p <= ref+11; p++ {
				score := 0
				for v := f.Area[1-axis] + 15; v < f.Area[3-axis]-15; v++ {
					i := p*step + v*offset
					if i < 0 || i+step+2 >= len(im.Pix) {
						return errGrid
					}
					a, b := im.Pix[i:], im.Pix[i+step:]
					score += min(100, absInt(int(a[0])-int(b[0]))+absInt(int(a[1])-int(b[1]))+absInt(int(a[2])-int(b[2])))
				}
				if score > peak {
					peak, at = score, p
				}
			}
			if absInt(at-ref) > 3 || peak < 1000 {
				return errGrid
			}
		}
	}
	return nil
}
func echoes(im *image.RGBA, f radarFit) ([]byte, int, error) {
	if err := checkGrid(im, f); err != nil {
		return nil, 0, err
	}
	palette := map[uint32]bool{}
	colorAt := func(x, y int) uint32 { return binary.BigEndian.Uint32(im.Pix[im.PixOffset(x, y):]) }
	for y := f.Legend[1]; y < f.Legend[2]; y++ {
		c := im.RGBAAt(f.Legend[0], y)
		hi, lo := max(c.R, c.G, c.B), min(c.R, c.G, c.B)
		if hi-lo >= 100 && lo <= 30 && hi >= 145 {
			palette[colorAt(f.Legend[0], y)] = true
		}
	}
	if len(palette) < 16 {
		return nil, 0, errGrid
	}
	w, h := f.Crop[2]-f.Crop[0], f.Crop[3]-f.Crop[1]
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	pixels := 0
	merc := func(lat float64) float64 { return math.Asinh(math.Tan(lat * math.Pi / 180)) }
	n, s := merc(f.Bounds[1][0]), merc(f.Bounds[0][0])
	for y := range h {
		lat := math.Atan(math.Sinh(n+(float64(y)+.5)*(s-n)/float64(h))) * 180 / math.Pi
		row := max(f.Crop[1], min(f.Crop[3]-1, int(math.Round(f.Slope*lat+f.Intercept))))
		for x := range w {
			c := colorAt(f.Crop[0]+x, row)
			if palette[c] {
				binary.BigEndian.PutUint32(dst.Pix[dst.PixOffset(x, y):], c)
				pixels++
			}
		}
	}
	var out bytes.Buffer
	if err := png.Encode(&out, dst); err != nil {
		return nil, 0, err
	}
	return out.Bytes(), pixels, nil
}
