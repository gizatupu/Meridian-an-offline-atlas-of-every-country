import json, os, math, re
from shapely.geometry import shape, mapping, Point, box
from shapely.ops import transform
from shapely.prepared import prep
import numpy as np
from PIL import Image, ImageDraw

RAW = "/workspace/project/build/raw"
OUT = "/workspace/project/web/data"
A = "/workspace/project/web/assets"

COUNTRIES = json.load(open(f"{OUT}/countries.json"))
BY3 = {c["iso3"]: c for c in COUNTRIES}
BY2 = {c["iso2"]: c for c in COUNTRIES}


def load(name):
    return json.load(open(f"{RAW}/{name}.geojson"))


def rnd(coords, nd=3):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], nd), round(coords[1], nd)]
    return [rnd(c, nd) for c in coords]


def round_geom(g):
    g = mapping(g)
    if g["type"] == "Polygon":
        g["coordinates"] = rnd(g["coordinates"])
    elif g["type"] == "MultiPolygon":
        g["coordinates"] = [rnd(p) for p in g["coordinates"]]
    elif g["type"] == "LineString":
        g["coordinates"] = rnd(g["coordinates"])
    elif g["type"] == "MultiLineString":
        g["coordinates"] = [rnd(l) for l in g["coordinates"]]
    return g


def norm(s):
    return re.sub(r"[^a-z]", "", (s or "").lower())


def main():
    ne = load("ne_50m_admin_0_countries")
    name_map = {norm(c["name"]): c for c in COUNTRIES}
    for c in COUNTRIES:
        name_map.setdefault(norm(c["official"]), c)
    aliases = {
        "unitedstatesofamerica": "US", "unitedkingdom": "GB", "russland": "RU",
        "czechrepublic": "CZ", "macedonia": "MK", "swaziland": "SZ", "ivorycoast": "CI",
        "cotedivoire": "CI", "burma": "MM", "capeverde": "CV", "eastimor": "TL",
        "southkorea": "KR", "northkorea": "KP", "laos": "LA", "vietnam": "VN",
        "brunei": "BN", "bolivia": "BO", "venezuela": "VE", "tanzania": "TZ",
        "syria": "SY", "iran": "IR", "moldova": "MD", "palestine": "PS",
        "kosovo": "XK", "somaliland": "SOL", "ncyprus": "CYN", "westernsahara": "EH",
        "westsahara": "EH", "falklandislands": "FK", "saintbarthelemy": "BL",
        "sintmaarten": "SX", "stmartin": "MF", "curacao": "CW",
    }
    feats = []
    matched = set()
    for f in ne["features"]:
        p = f["properties"]
        g = shape(f["geometry"])
        if g.is_empty:
            continue
        iso3 = p.get("ADM0_A3") if p.get("ADM0_A3") not in (None, "-99", -99) else p.get("ISO_A3")
        iso3 = iso3 if iso3 not in (None, "-99", -99) else None
        rec = BY3.get(iso3) if iso3 else None
        if rec is None:
            alias = aliases.get(norm(p.get("NAME")))
            if alias and len(alias) == 2:
                rec = BY2.get(alias)
            elif alias:
                iso3 = alias
            if rec is None:
                rec = name_map.get(norm(p.get("NAME"))) or name_map.get(norm(p.get("NAME_LONG")))
        if rec:
            iso3 = rec["iso3"]
            matched.add(iso3)
        gs = g.simplify(0.015, preserve_topology=True)
        if gs.is_empty:
            gs = g
        b = gs.bounds
        # label point inside polygon (representative point)
        rp = gs.representative_point()
        feats.append({
            "type": "Feature",
            "geometry": round_geom(gs),
            "properties": {
                "iso3": iso3, "iso2": rec["iso2"] if rec else None,
                "name": rec["name"] if rec else p.get("NAME"),
                "type": p.get("TYPE"), "continent": p.get("CONTINENT"),
                "bbox": [round(x, 3) for x in b],
                "label": [round(rp.x, 3), round(rp.y, 3)],
                "pop": p.get("POP_EST"), "gdp": p.get("GDP_MD"),
                "minzoom": p.get("MIN_ZOOM") or p.get("MIN_LABEL"),
            },
        })
    # add tiny territories missing from the 50m file using the 10m boundaries
    missing_iso = {c["iso3"] for c in COUNTRIES if c["iso3"] not in matched}
    if missing_iso:
        ne10 = load("ne_10m_admin_0_countries")
        for f in ne10["features"]:
            p = f["properties"]
            a3 = p.get("ADM0_A3")
            if a3 not in missing_iso:
                continue
            rec = BY3.get(a3)
            g = shape(f["geometry"]).simplify(0.005, preserve_topology=True)
            if g.is_empty:
                continue
            b = g.bounds
            rp = g.representative_point()
            feats.append({"type": "Feature", "geometry": round_geom(g),
                          "properties": {"iso3": a3, "iso2": rec["iso2"], "name": rec["name"],
                                         "type": p.get("TYPE"), "continent": p.get("CONTINENT"),
                                         "bbox": [round(x, 3) for x in b], "label": [round(rp.x, 3), round(rp.y, 3)],
                                         "pop": p.get("POP_EST"), "gdp": p.get("GDP_MD"),
                                         "minzoom": p.get("MIN_ZOOM")}})
            matched.add(a3)
            missing_iso.discard(a3)
    world = {"type": "FeatureCollection", "features": feats}
    os.makedirs(OUT, exist_ok=True)
    json.dump(world, open(f"{OUT}/world.geojson", "w"), separators=(",", ":"), ensure_ascii=False)
    print("world features", len(feats), "size MB", round(os.path.getsize(f"{OUT}/world.geojson") / 1e6, 2))
    missing = [c["name"] for c in COUNTRIES if c["iso3"] not in matched]
    print("countries without geometry:", len(missing), missing[:40])

    # per-country bounds for maps
    bounds = {}
    gj = {f["properties"]["iso3"]: f for f in feats if f["properties"]["iso3"]}
    for c in COUNTRIES:
        f = gj.get(c["iso3"])
        if not f:
            continue
        b = f["properties"]["bbox"]
        bounds[c["iso3"]] = b
    json.dump(bounds, open(f"{OUT}/bounds.json", "w"), separators=(",", ":"))
    missing2 = [c["name"] for c in COUNTRIES if c["iso3"] not in bounds]
    print("no bounds:", missing2[:20])


if __name__ == "__main__":
    main()
