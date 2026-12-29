import json, os, math
import numpy as np
from PIL import Image
from proj import forward, inverse, bounds

RAW = "/workspace/project/build/raw"
OUT = "/workspace/project/web/data"
A = "/workspace/project/web/assets"
Image.MAX_IMAGE_PIXELS = None

SRC = f"{RAW}/ne2hr/NE2_HR_LC_SR_W_DR.tif"
SRC_SMALL = f"{RAW}/ne2/NE2_50M_SR_W/NE2_50M_SR_W.tif"
XB, YB = bounds()


def dest_grid(xmin, ymin, xmax, ymax, w, h):
    xs = np.linspace(xmin, xmax, w)
    ys = np.linspace(ymax, ymin, h)
    return np.meshgrid(xs, ys)


def warp(src_img, xmin, ymin, xmax, ymax, w, h):
    X, Y = dest_grid(xmin, ymin, xmax, ymax, w, h)
    lon, lat = inverse(X, Y)
    valid = (np.abs(lon) <= 180) & (np.abs(lat) <= 89.99)
    W, H = src_img.size
    sx = (lon + 180) / 360 * W - 0.5
    sy = (90 - lat) / 180 * H - 0.5
    x0 = np.floor(sx).astype(int)
    y0 = np.floor(sy).astype(int)
    fx = (sx - x0)[..., None]
    fy = (sy - y0)[..., None]
    arr = np.asarray(src_img)
    x0c, x1c = np.clip(x0, 0, W - 1), np.clip(x0 + 1, 0, W - 1)
    y0c, y1c = np.clip(y0, 0, H - 1), np.clip(y0 + 1, 0, H - 1)
    top = arr[y0c, x0c] * (1 - fx) + arr[y0c, x1c] * fx
    bot = arr[y1c, x0c] * (1 - fx) + arr[y1c, x1c] * fx
    out = (top * (1 - fy) + bot * fy).astype(np.uint8)
    out[~valid] = (255, 255, 255) if out.shape[-1] == 3 else 255
    return Image.fromarray(out)


def proj_bbox(bb):
    minx, miny, maxx, maxy = bb
    pts = []
    for lon in np.linspace(minx, maxx, 40):
        for lat in np.linspace(miny, maxy, 40):
            x, y = forward(np.array([lon]), np.array([lat]))
            pts.append((float(x[0]), float(y[0])))
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def main():
    os.makedirs(f"{A}/maps/topo", exist_ok=True)
    bounds_lonlat = json.load(open(f"{OUT}/bounds.json"))
    proj = {}
    for iso3, bb in bounds_lonlat.items():
        proj[iso3] = proj_bbox(bb)
    json.dump(proj, open(f"{OUT}/bounds_proj.json", "w"), separators=(",", ":"))
    img_bounds = {}

    # global relief map from the 50m source
    small = Image.open(SRC_SMALL).convert("RGB")
    g = warp(small, -XB, -YB, XB, YB, 4000, int(4000 * YB / XB))
    g.save(f"{A}/maps/relief.jpg", quality=82, optimize=True, progressive=True)
    print("global relief KB", os.path.getsize(f"{A}/maps/relief.jpg") // 1024)

    src = Image.open(SRC).convert("RGB")
    print("source", src.size)
    aspect = 820 / 512
    for i, (iso3, pb) in enumerate(proj.items()):
        xmin, ymin, xmax, ymax = pb
        cx, cy = (xmin + xmax) / 2, (ymin + ymax) / 2
        wspan = (xmax - xmin) * 1.12
        hspan = (ymax - ymin) * 1.12
        if wspan / hspan < aspect:
            wspan = hspan * aspect
        else:
            hspan = wspan / aspect
        xmin, xmax = cx - wspan / 2, cx + wspan / 2
        ymin, ymax = cy - hspan / 2, cy + hspan / 2
        ow, oh = 820, 512
        img_bounds[iso3] = [round(xmin, 5), round(ymin, 5), round(xmax, 5), round(ymax, 5)]
        # source crop in lon/lat to reduce memory
        lon, lat = inverse(np.array([xmin, xmax, xmin, xmax]), np.array([ymin, ymin, ymax, ymax]))
        lo0, lo1 = float(lon.min()), float(lon.max())
        la0, la1 = float(lat.min()), float(lat.max())
        if lo1 - lo0 > 350:
            lo0, lo1 = -180, 180
        pad = 2.0
        lo0, lo1 = max(-180, lo0 - pad), min(180, lo1 + pad)
        la0, la1 = max(-89.9, la0 - pad), min(89.9, la1 + pad)
        W, H = src.size
        box = (int((lo0 + 180) / 360 * W), int((90 - la1) / 180 * H),
               int((lo1 + 180) / 360 * W) + 1, int((90 - la0) / 180 * H) + 1)
        crop = src.crop(box)
        img = warp(crop, xmin, ymin, xmax, ymax, ow, oh)
        img.save(f"{A}/maps/topo/{iso3}.jpg", quality=76, optimize=True, progressive=True)
        if i % 40 == 0:
            print(i, iso3, "crop", crop.size)
    json.dump(img_bounds, open(f"{OUT}/topo_bounds.json", "w"), separators=(",", ":"))
    total = sum(os.path.getsize(f"{A}/maps/topo/{f}") for f in os.listdir(f"{A}/maps/topo"))
    print("topo files", len(os.listdir(f"{A}/maps/topo")), "total MB", round(total / 1e6, 1))


if __name__ == "__main__":
    main()
