"""Optional offline validation only. Run from project root with Python 3.12,
xradar 0.13, xarray, scipy, pyproj and numpy. No production dependencies."""
from pathlib import Path
from urllib.request import urlopen
import hashlib, json, sys
import numpy as np
import xarray as xr
import xradar as xd
from pyproj import CRS, Transformer
from scipy.spatial import cKDTree

def make_grid(path):
    with xr.open_dataset(str(path), engine="iris", group="sweep_0") as sw:
        ds = xd.georeference.get_x_y_z(sw)
        assert abs(float(np.median(ds.elevation)) - .5) < .1
        crs = CRS.from_proj4(f"+proj=aeqd +lat_0={float(ds.latitude)} +lon_0={float(ds.longitude)} +datum=WGS84 +units=m")
        tr = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
        # Same footprint as the application, north up. Use only the nearest gate.
        fit = json.loads(Path("fixtures/radar/fit.json").read_text())["products"]["munchique"]
        (south,west),(north,east) = fit["bounds"]
        y,x = np.mgrid[-32:33,-32:33]
        lon = west + (x+150.5)*(east-west)/320
        top,bot = np.arcsinh(np.tan(np.radians([north,south])))
        lat = np.degrees(np.arctan(np.sinh(top + (y+155.5)*(bot-top)/295)))
        a,b = tr.transform(lon,lat)
        xy = np.column_stack((ds.x.values.ravel(),ds.y.values.ravel()))
        ok = np.isfinite(xy).all(axis=1)
        d,i = cKDTree(xy[ok]).query(np.column_stack((a.ravel(),b.ravel())))
        v = ds.DBZH.transpose(*ds.x.dims).values.ravel()[ok][i]
        # Unknown remains unknown. Scores are ordinal bins, not a calibration of GIF colors.
        valid = np.isfinite(v) & (d < 350)
        ranks = np.where(valid & (v>=10), np.clip(1+np.floor((v-10)*1.4),1,72),0)
        return {"grid":ranks.astype(int).tolist(),"valid":valid.astype(int).tolist(),
                "time":str(ds.time.min().values)[:19]+"Z"}

if __name__ == "__main__":
    target=Path(sys.argv[1])
    target.mkdir(parents=True,exist_ok=True)
    results={}
    for obj in json.loads(Path("testdata/raw-sources.json").read_text()):
        path=target/obj["name"]
        if not path.exists():
            assert obj["url"].startswith("https://s3-radaresideam.s3.amazonaws.com/l2_data/")
            with urlopen(obj["url"],timeout=45) as res:
                data=res.read(12_000_000)
            assert hashlib.sha256(data).hexdigest()==obj["sha256"]
            path.write_bytes(data)
        assert hashlib.sha256(path.read_bytes()).hexdigest()==obj["sha256"]
        results[obj["stamp"]]=make_grid(path)
        print(obj["stamp"],results[obj["stamp"]]["time"],flush=True)
    (target/"grids.json").write_text(json.dumps(results,separators=(",",":")))
