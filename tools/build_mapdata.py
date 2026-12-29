import json, os
from shapely.geometry import shape, mapping
from shapely.ops import linemerge

RAW = "/workspace/project/build/raw"
OUT = "/workspace/project/web/data"


def rnd(c, nd=3):
    if isinstance(c[0], (int, float)):
        return [round(c[0], nd), round(c[1], nd)]
    return [rnd(x, nd) for x in c]


def simp(g, tol):
    s = g.simplify(tol, preserve_topology=True)
    m = mapping(s)
    m["coordinates"] = rnd(m["coordinates"])
    return m


def main():
    # rivers
    d = json.load(open(f"{RAW}/ne_50m_rivers_lake_centerlines.geojson"))
    feats = []
    for f in d["features"]:
        p = f["properties"]
        g = shape(f["geometry"])
        if g.is_empty:
            continue
        feats.append({"type": "Feature", "geometry": simp(g, 0.03),
                      "properties": {"name": p.get("name_en") or p.get("name"),
                                     "rank": p.get("scalerank"), "kind": p.get("featurecla")}})
    json.dump({"type": "FeatureCollection", "features": feats}, open(f"{OUT}/rivers.geojson", "w"),
              separators=(",", ":"), ensure_ascii=False)
    print("rivers", len(feats), os.path.getsize(f"{OUT}/rivers.geojson") // 1024, "KB")

    # lakes
    d = json.load(open(f"{RAW}/ne_50m_lakes.geojson"))
    feats = []
    for f in d["features"]:
        p = f["properties"]
        g = shape(f["geometry"])
        if g.is_empty:
            continue
        feats.append({"type": "Feature", "geometry": simp(g, 0.02),
                      "properties": {"name": p.get("name_en") or p.get("name")}})
    json.dump({"type": "FeatureCollection", "features": feats}, open(f"{OUT}/lakes.geojson", "w"),
              separators=(",", ":"), ensure_ascii=False)
    print("lakes", len(feats), os.path.getsize(f"{OUT}/lakes.geojson") // 1024, "KB")

    # physical region labels
    out = []
    for fn in ["ne_50m_geography_regions_points", "ne_10m_geography_regions_points"]:
        d = json.load(open(f"{RAW}/{fn}.geojson"))
        for f in d["features"]:
            p = f["properties"]
            nm = p.get("name_en") or p.get("name")
            if not nm:
                continue
            g = shape(f["geometry"])
            out.append({"name": nm, "type": p.get("featurecla"), "lon": round(g.x, 2), "lat": round(g.y, 2)})
    # peaks with elevation
    d = json.load(open(f"{RAW}/ne_10m_geography_regions_elevation_points.geojson"))
    peaks = []
    for f in d["features"]:
        p = f["properties"]
        nm = p.get("name_en") or p.get("name")
        if not nm:
            continue
        g = shape(f["geometry"])
        peaks.append({"name": nm, "type": "peak", "m": p.get("elevation"),
                      "lon": round(g.x, 2), "lat": round(g.y, 2)})
    # dedupe by name+coords
    seen, labels = set(), []
    for x in out + peaks:
        k = (x["name"].lower(), round(x["lon"]), round(x["lat"]))
        if k in seen:
            continue
        seen.add(k)
        labels.append(x)
    json.dump(labels, open(f"{OUT}/labels.json", "w"), separators=(",", ":"), ensure_ascii=False)
    print("labels", len(labels), os.path.getsize(f"{OUT}/labels.json") // 1024, "KB")

    # cities for world map
    d = json.load(open(f"{RAW}/ne_50m_populated_places.geojson"))
    cities = []
    for f in d["features"]:
        p = f["properties"]
        pop = p.get("POP_MAX") or 0
        if pop < 250000:
            continue
        g = shape(f["geometry"])
        cities.append({"name": p.get("NAME"), "pop": pop, "lon": round(g.x, 2), "lat": round(g.y, 2),
                       "cap": bool(p.get("ADM0CAP")), "rank": p.get("SCALERANK")})
    cities.sort(key=lambda x: -x["pop"])
    json.dump(cities, open(f"{OUT}/cities.json", "w"), separators=(",", ":"), ensure_ascii=False)
    print("cities", len(cities), os.path.getsize(f"{OUT}/cities.json") // 1024, "KB")


if __name__ == "__main__":
    main()
