import json, re, html, os
from fbmap import build

RAW = "/workspace/project/build/raw"


def clean(s):
    if not isinstance(s, str):
        return s
    s = html.unescape(s)
    s = re.sub(r"<br\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"</?(em|strong|b|i|span|p|div)[^>]*>", "", s, flags=re.I)
    s = s.replace("\u00a0", " ").replace("\u2019", "'")
    return re.sub(r"\s+", " ", s).strip()


def tree(node):
    if isinstance(node, dict):
        if "text" in node and isinstance(node["text"], str) and len(node) == 1:
            return clean(node["text"])
        return {clean(k): tree(v) for k, v in node.items()}
    if isinstance(node, str):
        return clean(node)
    return node


def sub(d, *path):
    for p in path:
        if not isinstance(d, dict):
            return None
        if p in d:
            d = d[p]
            continue
        k = next((k for k in d if clean(k).lower() == p.lower()), None)
        if k is None:
            return None
        d = d[k]
    return d


def first_text(v):
    if isinstance(v, str):
        return clean(v)
    if isinstance(v, dict):
        if isinstance(v.get("text"), str):
            return clean(v["text"])
        for k, val in v.items():
            if clean(k).lower().startswith("note"):
                continue
            r = first_text(val)
            if r:
                return r
    return None


def txt(d, *path):
    return first_text(sub(d, *path))


NUM = re.compile(r"-?\d[\d,]*\.?\d*")


def num(s, mult_words=True):
    if not isinstance(s, str):
        return None
    s2 = s.replace("\u2212", "-")
    m = NUM.search(s2)
    if not m:
        return None
    v = float(m.group(0).replace(",", ""))
    if mult_words:
        low = s2.lower()
        if re.search(r"\bmillion\b", low) and v < 1e6:
            v *= 1_000_000
        elif re.search(r"\bbillion\b", low) and v < 1e9:
            v *= 1_000_000_000
        elif re.search(r"\btrillion\b", low) and v < 1e12:
            v *= 1_000_000_000_000
    return v


def parse_coord(s):
    if not isinstance(s, str):
        return None
    nums = re.findall(r"\d+\.?\d*", s)
    if len(nums) < 2:
        return None
    lat, lon = float(nums[0]), float(nums[1])
    if "S" in s.upper():
        lat = -lat
    if "W" in s.upper():
        lon = -lon
    return [round(lon, 4), round(lat, 4)]


MINERAL_GROUPS = [
    ("Energy", ["coal", "petroleum", "oil", "natural gas", "gas", "uranium", "thorium", "peat", "shale", "geothermal", "hydropower", "solar", "wind", "biomass"]),
    ("Precious metals", ["gold", "silver", "platinum", "palladium", "rhodium", "iridium", "osmium", "ruthenium"]),
    ("Ferro-alloy & specialty metals", ["iron", "manganese", "chromium", "chromite", "nickel", "cobalt", "molybdenum", "tungsten", "vanadium", "titanium", "ilmenite", "rutile", "zirconium", "niobium", "tantalum", "beryllium", "lithium", "rare earth", "germanium", "gallium", "cesium", "ferroalloys"]),
    ("Base & industrial metals", ["copper", "lead", "zinc", "tin", "bauxite", "aluminum", "aluminium", "antimony", "mercury", "cadmium", "arsenic", "bismuth", "magnesium"]),
    ("Gemstones", ["diamond", "gemstone", "gem", "ruby", "sapphire", "emerald", "garnet", "tanzanite", "opal", "jade", "amethyst", "topaz", "tourmaline", "lapis", "turquoise", "spinel", "peridot"]),
    ("Industrial & agricultural minerals", ["limestone", "gypsum", "salt", "phosphate", "potash", "soda ash", "fluorspar", "graphite", "asbestos", "barite", "sulfur", "sulphur", "clay", "kaolin", "silica", "sand", "gravel", "marble", "granite", "talc", "mica", "magnesite", "dolomite", "diatomite", "perlite", "zeolite", "feldspar", "bentonite", "pumice", "dimension stone", "cement", "lime"]),
    ("Biological & water resources", ["timber", "forest", "fish", "wildlife", "hydropower", "fresh water", "water", "fertile land", "arable land", "pasture", "agriculture"]),
]


def classify_minerals(text):
    if not text:
        return {}
    low = " " + re.sub(r"<[^>]+>", " ", text.lower()) + " "
    out = {}
    for group, kws in MINERAL_GROUPS:
        found = [k for k in kws if re.search(r"\b" + re.escape(k) + r"\b", low)]
        if found:
            order = {k: low.find(k) for k in found}
            out[group] = sorted(set(found), key=lambda k: order.get(k, 999))
    return out


def parse_cities(s):
    if not s:
        return []
    entries = []
    marks = list(re.finditer(r"([\d.]+)\s*(million|thousand)\s+", s))
    if marks:
        for i, m in enumerate(marks):
            seg = s[m.end(): marks[i + 1].start() if i + 1 < len(marks) else len(s)]
            entries.append((float(m.group(1)) * (1e6 if m.group(2) == "million" else 1e3), seg))
    else:
        for seg in s.split(","):
            entries.append((None, seg))
    out = []
    for pop, seg in entries:
        seg = clean(seg).strip(" ,;")
        capital = "(capital)" in seg.lower()
        seg = re.sub(r"\(capital\)", "", seg, flags=re.I)
        seg = re.sub(r"\(\d{4}\)", "", seg)
        name = clean(seg).strip(" ,;.")
        if not name or len(name) < 2:
            continue
        if name.isupper():
            name = name.title()
        out.append({"name": name, "pop": int(pop) if pop else None, "capital": capital})
    seen, res = set(), []
    for c in out:
        key = c["name"].lower()
        if key in seen:
            continue
        seen.add(key)
        res.append(c)
    return res[:12]


def build_record(code, rec, ml):
    d = rec["data"]
    g = d.get("Geography", {}) or {}
    p = d.get("People and Society", {}) or {}
    gov = d.get("Government", {}) or {}
    eco = d.get("Economy", {}) or {}
    tr = d.get("Transportation", {}) or {}
    en = d.get("Energy", {}) or {}
    cm = d.get("Communications", {}) or {}
    ev = d.get("Environment", {}) or {}
    intro = d.get("Introduction", {}) or {}

    name = clean(ml["name"]["common"])
    official = clean(ml["name"]["official"])
    native = native_lang = None
    try:
        nk = list(ml["name"]["native"].keys())[0]
        native = clean(ml["name"]["native"][nk]["common"])
        native_lang = ml["languages"].get(nk, nk)
    except Exception:
        pass

    land = num(txt(g, "Area", "land"))
    water = num(txt(g, "Area", "water"))
    total = num(txt(g, "Area", "total")) or (ml.get("area") or 0)
    pop = num(txt(p, "Population", "total")) or num(txt(p, "Population")) or (ml.get("population") or 0)
    pop_year = None
    m = re.search(r"\((\d{4})\s*est", txt(p, "Population", "total") or "")
    if m:
        pop_year = int(m.group(1))

    borders_txt = txt(g, "Land boundaries", "border countries") or ""
    borders = [clean(x) for x in re.split(r";", borders_txt) if clean(x)]
    highest_txt = txt(g, "Elevation", "highest point") or ""
    lowest_txt = txt(g, "Elevation", "lowest point") or ""

    def peak(s):
        if not s:
            return None
        mm = re.search(r"(-?\d[\d,\.]*)\s*m\b", s)
        if mm:
            mval = int(num(mm.group(0)))
            nm = (s[:mm.start()] + " " + s[mm.end():]).strip(" ;,-")
        else:
            nums = re.findall(r"-?\d[\d,\.]*", s)
            mval = int(num(nums[-1])) if nums else None
            nm = re.sub(r"-?\d[\d,\.]*\s*$", "", s).strip(" ;,-")
        nm = re.sub(r"\([^)]*\)", "", nm).strip(" ;,-")
        return {"name": nm or clean(s), "m": mval}

    anthem_raw = sub(gov, "National anthem(s)") or {}
    anthem = {
        "title": txt(anthem_raw, "title"),
        "credit": txt(anthem_raw, "lyrics/music"),
        "history": txt(anthem_raw, "history"),
    }
    if not anthem["title"]:
        anthem = None

    def person(s):
        if not s:
            return None
        mm = re.match(r"(.*?)\s*\(since\s*([^)]+)\)", s)
        if mm:
            return {"name": clean(mm.group(1)), "since": clean(mm.group(2))}
        return {"name": clean(s), "since": None}

    cities = parse_cities(txt(p, "Major urban areas - population"))
    cap_name = txt(gov, "Capital", "name") or (ml.get("capital") or [None])[0]
    if cap_name:
        cap_name = clean(cap_name)
        for c in cities:
            if c["name"].lower() == cap_name.lower():
                c["capital"] = True
    if cap_name and not any(c["capital"] for c in cities):
        cities.insert(0, {"name": cap_name, "pop": None, "capital": True})
    cities.sort(key=lambda c: 0 if c["capital"] else 1)

    currencies = [{"code": k, "name": v.get("name"), "symbol": v.get("symbol")} for k, v in (ml.get("currencies") or {}).items()]
    langs = list((ml.get("languages") or {}).values())
    idd = ml.get("idd") or {}
    calling = (idd.get("root") or "") + (idd.get("suffixes") or [""])[0]

    density = (pop / land) if (pop and land) else None
    resources = txt(g, "Natural resources")

    return {
        "id": code,
        "iso2": ml["cca2"], "iso3": ml["cca3"], "ccn3": ml.get("ccn3"),
        "name": name, "official": official, "native": native, "nativeLang": native_lang,
        "region": ml.get("region"), "subregion": ml.get("subregion"),
        "continent": (ml.get("continents") or [None])[0],
        "flagEmoji": ml.get("flag"),
        "latlng": ml.get("latlng"),
        "independent": ml.get("independent"), "unMember": ml.get("unMember"),
        "landlocked": ml.get("landlocked"),
        "capital": {
            "name": clean(cap_name) if cap_name else None,
            "coords": parse_coord(txt(gov, "Capital", "geographic coordinates")),
            "timezone": txt(gov, "Capital", "time difference"),
            "etymology": txt(gov, "Capital", "etymology"),
        },
        "stats": {
            "population": int(pop) if pop else None, "popYear": pop_year,
            "areaKm2": int(total) if total else None,
            "landKm2": int(land) if land else None,
            "waterKm2": int(water) if water else None,
            "density": round(density, 1) if density else None,
            "coastlineKm": int(num(txt(g, "Coastline"))) if num(txt(g, "Coastline")) else None,
            "borders": len(ml.get("borders") or []),
            "borderKm": int(num(txt(g, "Land boundaries", "total"))) if num(txt(g, "Land boundaries", "total")) else None,
            "highest": peak(highest_txt), "lowest": peak(lowest_txt),
            "meanElevM": int(num(txt(g, "Elevation", "mean elevation"))) if num(txt(g, "Elevation", "mean elevation")) else None,
            "gdpPc": num(txt(eco, "Real GDP per capita")),
            "gdpPpp": num(txt(eco, "Real GDP (purchasing power parity)")),
            "gdpGrowth": num(txt(eco, "Real GDP growth rate")),
            "lifeExp": num(txt(p, "Life expectancy at birth", "total population")) or num(txt(p, "Life expectancy at birth")),
            "medianAge": num(txt(p, "Median age", "total")),
            "literacy": num(txt(p, "Literacy", "total population")) or num(txt(p, "Literacy")),
            "popGrowth": num(txt(p, "Population growth rate")),
            "fertility": num(txt(p, "Total fertility rate")),
            "urbanPct": num(txt(p, "Urbanization", "urban population")) or num(txt(p, "Urbanization")),
            "forestPct": num(txt(ev, "Land use", "forest")) or num(txt(g, "Land use", "forest")),
            "arablePct": num(txt(ev, "Land use", "agricultural land: arable land")) or num(txt(g, "Land use", "agricultural land: arable land")),
            "irrigatedKm2": num(txt(g, "Irrigated land")),
            "internetPct": num(txt(cm, "Internet users", "percent of population")),
            "electricityAccess": num(txt(en, "Electricity access")),
        },
        "identity": {
            "demonym": txt(p, "Nationality", "noun") or txt(p, "Nationality", "adjective"),
            "languages": langs,
            "languagesText": txt(p, "Languages", "Languages") or txt(p, "Languages"),
            "religions": txt(p, "Religions"),
            "ethnicGroups": txt(p, "Ethnic groups"),
            "currencies": currencies,
            "drives": (ml.get("car") or {}).get("side"),
            "tld": (ml.get("tld") or [None])[0],
            "callingCode": calling or None,
            "timezones": ml.get("timezones") or [],
        },
        "government": {
            "type": txt(gov, "Government type"),
            "headOfState": person(txt(gov, "Executive branch", "chief of state")),
            "headOfGovernment": person(txt(gov, "Executive branch", "head of government")),
            "independence": txt(gov, "Independence"),
            "legalSystem": txt(gov, "Legal system"),
            "constitution": txt(gov, "Constitution", "history"),
            "suffrage": txt(gov, "Suffrage"),
            "nationalHoliday": txt(gov, "National holiday"),
            "anthem": anthem,
            "symbols": txt(gov, "National symbol(s)"),
            "colors": txt(gov, "National color(s)"),
            "coatOfArms": txt(gov, "National coat of arms"),
            "flagDescription": txt(gov, "Flag", "description"),
            "adminDivisions": txt(gov, "Administrative divisions"),
            "legislature": txt(gov, "Legislative branch", "description") or txt(gov, "Legislative branch"),
            "judiciary": txt(gov, "Judicial branch", "highest court(s)") or txt(gov, "Judicial branch"),
            "background": txt(intro, "Background"),
        },
        "physical": {
            "location": txt(g, "Location"),
            "coords": txt(g, "Geographic coordinates"),
            "climate": txt(g, "Climate"),
            "terrain": txt(g, "Terrain"),
            "highest": peak(highest_txt),
            "lowest": peak(lowest_txt),
            "naturalResources": resources,
            "minerals": classify_minerals(resources),
            "lakes": txt(g, "Major lakes (area sq km)"),
            "watersheds": tree(sub(g, "Major watersheds (area sq km)")),
            "aquifers": txt(g, "Major aquifers"),
            "landUse": tree(sub(g, "Land use")),
            "hazards": txt(g, "Natural hazards"),
            "issues": txt(ev, "Environmental issues"),
            "populationDistribution": txt(p, "Population distribution"),
        },
        "transport": {
            "railways": txt(tr, "Railways", "total") or txt(tr, "Railways"),
            "roadways": txt(tr, "Roadways", "total") or txt(tr, "Roadways") or txt(tr, "Roadways - total"),
            "waterways": txt(tr, "Waterways"),
            "ports": txt(tr, "Ports", "key ports") or txt(tr, "Ports"),
            "portsCount": txt(tr, "Ports", "total ports"),
            "airports": txt(tr, "Airports"),
            "airportsPaved": txt(tr, "Airports - with paved runways", "total") or txt(tr, "Airports - with paved runways"),
            "merchantMarine": txt(tr, "Merchant marine", "total"),
            "pipelines": txt(tr, "Pipelines"),
        },
        "economy": {
            "gdpPpp": txt(eco, "Real GDP (purchasing power parity)", "total"),
            "gdpPc": txt(eco, "Real GDP per capita"),
            "growth": txt(eco, "Real GDP growth rate"),
            "composition": tree(sub(eco, "GDP - composition, by sector of origin") or sub(eco, "GDP - composition, by end use")),
            "agriculture": txt(eco, "Agricultural products"),
            "industries": txt(eco, "Industries"),
            "exports": txt(eco, "Exports", "commodities"),
            "imports": txt(eco, "Imports", "commodities"),
            "unemployment": txt(eco, "Unemployment rate"),
            "inflation": txt(eco, "Inflation rate (consumer prices)"),
            "poverty": txt(eco, "Population below poverty line"),
        },
        "energy": {
            "access": txt(en, "Electricity access", "electrification - total population"),
            "production": txt(en, "Electricity", "installed generating capacity") or txt(en, "Electricity generation"),
            "sources": tree(sub(en, "Electricity generation sources")),
        },
        "people": tree(p),
        "cities": cities,
        "facts": {k: tree(v) for k, v in d.items() if k in ("Geography", "People and Society", "Environment", "Government", "Economy", "Energy", "Communications", "Transportation", "Military and Security", "Transnational Issues", "Introduction", "Space", "Terrorism")},
    }


def main():
    fb, ml, mapping, unmatched = build()
    countries = [build_record(code, fb[code], m) for code, m in mapping.items()]
    have = {c["iso2"] for c in countries}
    for c in ml:
        if c["cca2"] in have or c["cca3"] == "UM":
            continue
        countries.append({
            "id": c["cca2"].lower(), "iso2": c["cca2"], "iso3": c["cca3"], "ccn3": c.get("ccn3"),
            "name": c["name"]["common"], "official": c["name"]["official"], "native": None, "nativeLang": None,
            "region": c.get("region"), "subregion": c.get("subregion"),
            "continent": (c.get("continents") or [None])[0], "flagEmoji": c.get("flag"),
            "latlng": c.get("latlng"), "independent": c.get("independent"), "unMember": c.get("unMember"),
            "landlocked": c.get("landlocked"),
            "capital": {"name": (c.get("capital") or [None])[0], "coords": None, "timezone": None, "etymology": None},
            "stats": {"population": c.get("population"), "areaKm2": c.get("area"), "landKm2": None, "waterKm2": None,
                      "density": round(c["population"] / c["area"], 1) if c.get("population") and c.get("area") else None,
                      "borders": len(c.get("borders") or [])},
            "identity": {"languages": list((c.get("languages") or {}).values()),
                         "currencies": [{"code": k, "name": v.get("name"), "symbol": v.get("symbol")} for k, v in (c.get("currencies") or {}).items()],
                         "drives": (c.get("car") or {}).get("side"), "tld": (c.get("tld") or [None])[0],
                         "timezones": c.get("timezones") or []},
            "government": {}, "physical": {}, "transport": {}, "economy": {}, "energy": {}, "people": {},
            "cities": ([{"name": c["capital"][0], "pop": None, "capital": True}] if c.get("capital") else []),
            "facts": {}, "limited": True,
        })
    countries.sort(key=lambda x: (x["region"] or "", x["name"]))
    os.makedirs("/workspace/project/web/data", exist_ok=True)
    json.dump(countries, open("/workspace/project/web/data/countries.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print("countries:", len(countries))
    print("size MB:", round(os.path.getsize("/workspace/project/web/data/countries.json") / 1e6, 2))
    print("no head of state:", sum(1 for c in countries if not (c.get("government") or {}).get("headOfState")))
    print("no anthem:", sum(1 for c in countries if not (c.get("government") or {}).get("anthem")))
    print("no cities:", [c["name"] for c in countries if not c["cities"]][:10])
    print("no minerals:", [c["name"] for c in countries if not (c.get("physical") or {}).get("minerals")][:10])


if __name__ == "__main__":
    main()
