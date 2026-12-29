import json, os, re
from shapely.geometry import shape
from shapely.prepared import prep

RAW = "/workspace/project/build/raw"
OUT = "/workspace/project/web/data"

TYPE_LABEL = {
    "Range/mtn": "Mountain range", "Desert": "Desert", "Plain": "Plain", "Plateau": "Plateau",
    "Tundra": "Tundra", "Wetlands": "Wetland", "Basin": "Basin", "Valley": "Valley",
    "Delta": "Delta", "Foothills": "Foothills", "Gorge": "Gorge", "Lowland": "Lowland",
    "Island": "Island", "Island group": "Island group", "Pen/cape": "Cape / peninsula",
    "Isthmus": "Isthmus", "Geoarea": "Geographic region", "Coast": "Coast", "Peninsula": "Peninsula",
}


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("\u2019", "'")).strip()


def main():
    world = json.load(open(f"{OUT}/world.geojson"))
    geoms = {}
    for f in world["features"]:
        iso = f["properties"].get("iso3")
        if not iso:
            continue
        g = shape(f["geometry"])
        geoms[iso] = g if iso not in geoms else geoms[iso].union(g)
    prepd = {k: prep(v.buffer(0.02)) for k, v in geoms.items()}
    feats = {iso: {"rivers": [], "lakes": [], "regions": [], "peaks": [], "cities": []} for iso in geoms}

    def hits(g):
        return [iso for iso, pg in prepd.items() if pg.intersects(g)]

    rivers = json.load(open(f"{RAW}/ne_10m_rivers_lake_centerlines.geojson"))
    for f in rivers["features"]:
        p = f["properties"]
        nm = clean(p.get("name_en") or p.get("name"))
        rank = p.get("scalerank")
        if not nm or (rank or 0) > 9:
            continue
        g = shape(f["geometry"])
        for iso in hits(g):
            feats[iso]["rivers"].append({"name": nm, "rank": rank, "kind": p.get("featurecla")})

    lakes = json.load(open(f"{RAW}/ne_50m_lakes.geojson"))
    for f in lakes["features"]:
        p = f["properties"]
        nm = clean(p.get("name_en") or p.get("name"))
        if not nm:
            continue
        g = shape(f["geometry"])
        for iso in hits(g):
            inter = geoms[iso].intersection(g).area
            if inter > 0.01:
                feats[iso]["lakes"].append({"name": nm, "area": round(inter, 2)})

    regions = json.load(open(f"{RAW}/ne_50m_geography_regions_polys.geojson"))
    for f in regions["features"]:
        p = f["properties"]
        nm = clean(p.get("NAME_EN") or p.get("NAME"))
        fcl = p.get("FEATURECLA")
        if not nm or fcl in ("Continent", "Geoarea") or len(nm) < 3:
            continue
        g = shape(f["geometry"])
        if g.is_empty or g.area <= 0:
            continue
        for iso in hits(g):
            inter = geoms[iso].intersection(g).area
            share = inter / g.area if g.area else 0
            if share >= 0.12:
                feats[iso]["regions"].append({"name": nm.title() if nm.isupper() else nm,
                                              "type": TYPE_LABEL.get(fcl, fcl), "share": round(share, 2)})

    peaks = json.load(open(f"{RAW}/ne_10m_geography_regions_elevation_points.geojson"))
    for f in peaks["features"]:
        p = f["properties"]
        nm = clean(p.get("name_en") or p.get("name"))
        if not nm:
            continue
        pt = shape(f["geometry"])
        for iso in hits(pt):
            feats[iso]["peaks"].append({"name": nm, "m": p.get("elevation"),
                                        "lat": round(pt.y, 3), "lon": round(pt.x, 3)})

    places = json.load(open(f"{RAW}/ne_50m_populated_places.geojson"))
    for f in places["features"]:
        p = f["properties"]
        a3 = p.get("ADM0_A3") or p.get("SOV_A3")
        if a3 not in feats:
            continue
        pt = shape(f["geometry"])
        feats[a3]["cities"].append({
            "name": clean(p.get("NAME")), "pop": p.get("POP_MAX"),
            "lat": round(pt.y, 3), "lon": round(pt.x, 3),
            "capital": bool(p.get("ADM0CAP")), "rank": p.get("SCALERANK"),
        })
    for iso, d in feats.items():
        seen = set()
        uniq = []
        for r in sorted(d["rivers"], key=lambda x: (x.get("rank") or 99, x["name"])):
            if r["name"].lower() in seen:
                continue
            seen.add(r["name"].lower())
            uniq.append(r)
        d["rivers"] = uniq[:16]
        lk, seen = [], set()
        for l in sorted(d["lakes"], key=lambda x: -x["area"]):
            if l["name"].lower() in seen:
                continue
            seen.add(l["name"].lower())
            lk.append(l)
        d["lakes"] = lk[:10]
        rg, seen = [], set()
        for r in sorted(d["regions"], key=lambda x: -x["share"]):
            if r["name"].lower() in seen:
                continue
            seen.add(r["name"].lower())
            rg.append(r)
        d["regions"] = rg[:14]
        pk, seen = [], set()
        for p in sorted(d["peaks"], key=lambda x: -(x["m"] or 0)):
            if p["name"].lower() in seen:
                continue
            seen.add(p["name"].lower())
            pk.append(p)
        d["peaks"] = pk[:8]
        ct, seen = [], set()
        for c in sorted(d["cities"], key=lambda x: -(x["pop"] or 0)):
            if c["name"].lower() in seen:
                continue
            seen.add(c["name"].lower())
            ct.append(c)
        d["cities"] = ct[:18]

    json.dump(feats, open(f"{OUT}/features.json", "w"), separators=(",", ":"), ensure_ascii=False)
    print("size MB", round(os.path.getsize(f"{OUT}/features.json") / 1e6, 2))
    for iso in ["KEN", "USA", "FRA", "BRA", "CHN", "AUS", "IND"]:
        d = feats.get(iso, {})
        print(iso, "rivers", [r["name"] for r in d.get("rivers", [])][:6],
              "| regions", [(r["name"], r["type"]) for r in d.get("regions", [])][:6],
              "| cities", len(d.get("cities", [])), "| peaks", len(d.get("peaks", [])))


if __name__ == "__main__":
    main()
