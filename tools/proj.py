"""Equal Earth projection + raster warping helpers (shared by build scripts)."""
import math
import numpy as np

A1, A2, A3, A4 = 1.340264, -0.081106, 0.000893, 0.003796
M = math.sqrt(3) / 2

def forward(lon, lat):
    """lon/lat degrees -> projected x/y (unit sphere, x in [-2.707,2.707])."""
    lam = np.radians(lon)
    phi = np.radians(lat)
    th = np.arcsin(M * np.sin(phi))
    t2 = th * th
    t4 = t2 * t2
    t6 = t4 * t2
    t8 = t4 * t4
    den = 3 * (A1 + 3 * A2 * t2 + 7 * A3 * t6 + 9 * A4 * t8)
    x = (2 * math.sqrt(3) * lam * np.cos(th)) / den
    y = th * (A1 + t2 * (A2 + t4 * (A3 + A4 * t2)))
    return x, y

def inverse(x, y, iters=8):
    th = np.clip(y / A1, -math.pi / 2, math.pi / 2)
    for _ in range(iters):
        t2 = th * th; t4 = t2 * t2; t6 = t4 * t2; t8 = t4 * t4
        f = th * (A1 + t2 * (A2 + t4 * (A3 + A4 * t2))) - y
        d = A1 + 3 * A2 * t2 + 7 * A3 * t6 + 9 * A4 * t8
        th = th - f / d
    t2 = th * th; t4 = t2 * t2; t6 = t4 * t2; t8 = t4 * t4
    den = 3 * (A1 + 3 * A2 * t2 + 7 * A3 * t6 + 9 * A4 * t8)
    lam = x * den / (2 * math.sqrt(3) * np.cos(th))
    lat = np.degrees(np.arcsin(np.clip(np.sin(th) / M, -1, 1)))
    lon = np.degrees(lam)
    return lon, lat

def bounds():
    xs, _ = forward(np.array([180.0]), np.array([0.0]))
    _, ymax = forward(np.array([0.0]), np.array([90.0]))
    return float(xs[0]), float(ymax[0])   # 2.7066, 1.3172
