import json, os, math
import numpy as np
import shapefile
from PIL import Image, ImageDraw
from shapely.geometry import shape
from proj import inverse, bounds

RAW = "/workspace/project/build/raw"
OUT = "/workspace/project/web/data"
A = "/workspace/project/web/assets"

W, H = 3600, 1800  # 0.1 degree grid


def main():
    r = shapefile.Reader(f"{RAW}/eco/Ecoregions2017.shp", encoding="latin-1")
    fields = [f[0] for f in r.fields][1:]
    bi = fields.index("BIOME_NAME")
    ci = fields.index("COLOR_BIO")
    biomes, colors = {}, {}
    img = Image.new("L", (W, H), 0)
    draw = ImageDraw.Draw(img)
    for rec, shp in zip(r.records(), r.shapes()):
        bname = rec[bi]
        if bname not in biomes:
            biomes[bname] = len(biomes) + 1
            colors[bname] = rec[ci]
        bid = biomes[bname]
        pts = shp.points
        for i, part in enumerate(shp.parts):
            end = shp.parts[i + 1] if i + 1 < len(shp.parts) else len(pts)
            poly = [((x + 180) / 360 * W, (90 - y) / 180 * H) for x, y in pts[part:end]]
            if len(poly) >= 3:
                draw.polygon(poly, fill=bid)
    print("biomes:", biomes)

    world = json.load(open(f"{OUT}/world.geojson"))
    geoms = {}
    for f in world["features"]:
        iso = f["properties"].get("iso3")
        if not iso:
            continue
        g = shape(f["geometry"])
        geoms[iso] = g if iso not in geoms else geoms[iso].union(g)

    grid = np.array(img)
    lats = 90 - (np.arange(H) + 0.5) * (180 / H)
    weights = np.cos(np.radians(lats))[:, None]
    out = {}
    for iso, g in geoms.items():
        minx, miny, maxx, maxy = g.bounds
        x0 = max(0, int((minx + 180) / 360 * W))
        x1 = min(W, int((maxx + 180) / 360 * W) + 1)
        y0 = max(0, int((90 - maxy) / 180 * H))
        y1 = min(H, int((90 - miny) / 180 * H) + 1)
        if x1 <= x0 or y1 <= y0:
            continue
        mask = Image.new("L", (x1 - x0, y1 - y0), 0)
        md = ImageDraw.Draw(mask)
        polys = [g] if g.geom_type == "Polygon" else list(g.geoms)
        for p in polys:
            if p.is_empty:
                continue
            xy = [((x + 180) / 360 * W - x0, (90 - y) / 180 * H - y0) for x, y in p.exterior.coords]
            if len(xy) >= 3:
                md.polygon(xy, fill=1)
        m = np.array(mask).astype(bool)
        sub = grid[y0:y1, x0:x1]
        wts = weights[y0:y1, :]
        counts = np.bincount(sub[m].ravel(), weights=np.broadcast_to(wts, sub.shape)[m].ravel(),
                             minlength=len(biomes) + 1)
        total = counts[1:].sum()
        if total <= 0:
            continue
        inv = {v: k for k, v in biomes.items()}
        comp = []
        for bid, c in enumerate(counts):
            if bid == 0 or c <= 0:
                continue
            comp.append({"name": inv[bid], "pct": round(100 * c / total, 1), "color": colors[inv[bid]]})
        comp.sort(key=lambda x: -x["pct"])
        out[iso] = comp

    json.dump({"legend": colors, "countries": out}, open(f"{OUT}/biomes.json", "w"),
              separators=(",", ":"), ensure_ascii=False)
    print("size MB", round(os.path.getsize(f"{OUT}/biomes.json") / 1e6, 2))
    for iso in ["KEN", "USA", "BRA", "AUS", "RUS", "ARG"]:
        print(iso, [(c["name"], c["pct"]) for c in out.get(iso, [])][:5])

    # ---- biome map image (equirect -> Equal Earth) ----
    rgb = np.zeros((H, W, 4), dtype=np.uint8)
    for name, bid in biomes.items():
        hexcol = colors[name].lstrip("#")
        rr, gg, bb = int(hexcol[0:2], 16), int(hexcol[2:4], 16), int(hexcol[4:6], 16)
        rgb[grid == bid] = (rr, gg, bb, 255)
    src = Image.fromarray(rgb, "RGBA")
    xb, yb = bounds()
    ow, oh = 3000, int(3000 * yb / xb)
    xs = np.linspace(-xb, xb, ow)
    ys = np.linspace(yb, -yb, oh)
    X, Y = np.meshgrid(xs, ys)
    lon, lat = inverse(X, Y)
    valid = (np.abs(lon) <= 180) & (np.abs(lat) <= 90)
    sx = ((lon + 180) / 360 * (W - 1)).astype(int).clip(0, W - 1)
    sy = ((90 - lat) / 180 * (H - 1)).astype(int).clip(0, H - 1)
    arr = np.array(src)
    warped = arr[sy, sx]
    warped[~valid] = (0, 0, 0, 0)
    os.makedirs(f"{A}/maps", exist_ok=True)
    Image.fromarray(warped, "RGBA").save(f"{A}/maps/biomes.png", optimize=True)
    print("biome map", os.path.getsize(f"{A}/maps/biomes.png") // 1024, "KB")


if __name__ == "__main__":
    main()
