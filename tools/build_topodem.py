import json, os, math
import numpy as np
from PIL import Image, ImageFilter
from proj import forward, inverse, bounds

RAW = "/workspace/project/build/raw"
OUT = "/workspace/project/web/data"
A = "/workspace/project/web/assets"
Image.MAX_IMAGE_PIXELS = None
XB, YB = bounds()

SRC = f"{RAW}/etopo/ETOPO1_Ice_g_geotiff.tif"

# hypsometric palette (elevation m -> RGB)
PAL = [
    (-11000, (8, 32, 58)), (-7000, (12, 50, 82)), (-4000, (18, 78, 116)),
    (-2000, (34, 112, 152)), (-800, (62, 150, 181)), (-200, (120, 188, 208)),
    (0, (196, 224, 230)), (1, (205, 224, 178)), (120, (192, 214, 158)),
    (400, (176, 201, 134)), (700, (214, 210, 152)), (1100, (228, 205, 148)),
    (1600, (214, 183, 127)), (2200, (192, 153, 107)), (3000, (163, 121, 94)),
    (4000, (140, 106, 94)), (5000, (170, 158, 150)), (6000, (214, 212, 208)),
    (7500, (255, 255, 255)),
]


def build_lut():
    elevs = np.arange(-11000, 8001, 1, dtype=np.float32)
    pe = np.array([p[0] for p in PAL], dtype=np.float32)
    lut = np.zeros((len(elevs), 3), dtype=np.uint8)
    for c in range(3):
        pc = np.array([p[1][c] for p in PAL], dtype=np.float32)
        lut[:, c] = np.clip(np.interp(elevs, pe, pc), 0, 255).astype(np.uint8)
    return lut


def gradients(z):
    zf = z.astype(np.float32)
    gy, gx = np.gradient(zf)
    del zf
    return gx, gy


def hillshade(gx, gy, lat_rows):
    H, W = gx.shape
    shade = np.zeros((H, W), dtype=np.uint8)
    step = 256
    for y0 in range(0, H, step):
        y1 = min(H, y0 + step)
        lat = lat_rows[y0:y1][:, None]
        coslat = np.clip(np.cos(np.radians(lat)), 0.02, 1)
        dx = gx[y0:y1] / coslat
        dy = gy[y0:y1]
        slopex = np.arctan(dx / 1852.0)
        slopey = np.arctan(dy / 1852.0)
        slope = np.arctan(np.hypot(np.tan(slopex), np.tan(slopey)))
        aspect = np.arctan2(-dy, dx)
        az = math.radians(315)
        zen = math.radians(45)
        s = (math.cos(zen) * np.cos(slope) +
             math.sin(zen) * np.sin(slope) * np.cos(az - aspect))
        shade[y0:y1] = np.clip(s * 255, 0, 255).astype(np.uint8)
    return shade


def colorize(z, shade):
    H, W = z.shape
    lut = build_lut()
    out = np.zeros((H, W, 3), dtype=np.uint8)
    step = 512
    for y0 in range(0, H, step):
        y1 = min(H, y0 + step)
        zb = z[y0:y1]
        idx = np.clip(zb.astype(np.int32) + 11000, 0, 18999)
        base = lut[idx].astype(np.uint16)
        sh = (0.34 + 0.66 * (shade[y0:y1].astype(np.float32) / 255.0))[..., None]
        # soften shading over water
        water = (zb <= 0)[..., None]
        sh = np.where(water, 0.88 + 0.12 * sh, sh)
        out[y0:y1] = np.clip(base * sh, 0, 255).astype(np.uint8)
    return out


def warp_arr(arr, xmin, ymin, xmax, ymax, w, h, src_box=None, fill=(255, 255, 255), full=None):
    xs = np.linspace(xmin, xmax, w)
    ys = np.linspace(ymax, ymin, h)
    X, Y = np.meshgrid(xs, ys)
    lon, lat = inverse(X, Y)
    valid = (np.abs(lon) <= 180) & (np.abs(lat) <= 89.99)
    if src_box:
        bx0, by0, bx1, by1 = src_box
    else:
        bx0, by0, bx1, by1 = 0, 0, arr.shape[1], arr.shape[0]
    FW, FH = full if full else (arr.shape[1], arr.shape[0])
    sx = (lon + 180) / 360 * FW - bx0 - 0.5
    sy = (90 - lat) / 180 * FH - by0 - 0.5
    x0 = np.floor(sx).astype(int); y0 = np.floor(sy).astype(int)
    fx = (sx - x0)[..., None]; fy = (sy - y0)[..., None]
    hh, ww = arr.shape[:2]
    x0c, x1c = np.clip(x0, 0, ww - 1), np.clip(x0 + 1, 0, ww - 1)
    y0c, y1c = np.clip(y0, 0, hh - 1), np.clip(y0 + 1, 0, hh - 1)
    top = arr[y0c, x0c].astype(np.float32) * (1 - fx) + arr[y0c, x1c].astype(np.float32) * fx
    bot = arr[y1c, x0c].astype(np.float32) * (1 - fx) + arr[y1c, x1c].astype(np.float32) * fx
    out = (top * (1 - fy) + bot * fy).astype(np.uint8)
    out[~valid] = fill
    return out


def proj_bbox(bb):
    minx, miny, maxx, maxy = bb
    xs, ys = [], []
    for lon in np.linspace(minx, maxx, 30):
        for lat in np.linspace(miny, maxy, 30):
            x, y = forward(np.array([lon]), np.array([lat]))
            xs.append(float(x[0])); ys.append(float(y[0]))
    return min(xs), min(ys), max(xs), max(ys)


def main():
    img = Image.open(SRC)
    z = np.array(img, dtype=np.int16)
    print("z", z.shape, z.min(), z.max())
    H, W = z.shape
    lats = 90 - np.arange(H) * (180.0 / (H - 1))
    gx, gy = gradients(z)
    print("gradients done")
    shade = hillshade(gx, gy, lats)
    del gx, gy
    print("shade done")
    rgb = colorize(z, shade)
    print("color done")
    del shade
    img_rgb = Image.fromarray(rgb, "RGB")
    os.makedirs(f"{A}/maps/topo", exist_ok=True)

    g = warp_arr(rgb, -XB, -YB, XB, YB, 4200, int(4200 * YB / XB))
    gi = Image.fromarray(g).filter(ImageFilter.UnsharpMask(radius=2, percent=90, threshold=2))
    gi.save(f"{A}/maps/relief.jpg", quality=84, optimize=True, progressive=True)
    print("global KB", os.path.getsize(f"{A}/maps/relief.jpg") // 1024)

    tb = json.load(open(f"{OUT}/topo_bounds.json"))
    aspect = 820 / 512
    for i, (iso3, (xmin, ymin, xmax, ymax)) in enumerate(tb.items()):
        ow, oh = 820, 512
        lon, lat = inverse(np.array([xmin, xmax, xmin, xmax]), np.array([ymin, ymin, ymax, ymax]))
        lo0, lo1 = float(lon.min()) - 2, float(lon.max()) + 2
        la0, la1 = float(lat.min()) - 2, float(lat.max()) + 2
        if lo1 - lo0 > 350:
            lo0, lo1 = -180, 180
        bx0 = max(0, int((max(-180, lo0) + 180) / 360 * W) - 1)
        bx1 = min(W, int((min(180, lo1) + 180) / 360 * W) + 2)
        by0 = max(0, int((90 - min(89.9, la1)) / 180 * H) - 1)
        by1 = min(H, int((90 - max(-89.9, la0)) / 180 * H) + 2)
        crop = rgb[by0:by1, bx0:bx1]
        arr = warp_arr(crop, xmin, ymin, xmax, ymax, ow, oh, src_box=(bx0, by0, bx1, by1), full=(W, H))
        im = Image.fromarray(arr).filter(ImageFilter.UnsharpMask(radius=1.6, percent=110, threshold=1))
        im.save(f"{A}/maps/topo/{iso3}.jpg", quality=80, optimize=True, progressive=True)
        if i % 50 == 0:
            print(i, iso3)
    total = sum(os.path.getsize(f"{A}/maps/topo/{f}") for f in os.listdir(f"{A}/maps/topo"))
    print("files", len(os.listdir(f"{A}/maps/topo")), "MB", round(total / 1e6, 1))


if __name__ == "__main__":
    main()
