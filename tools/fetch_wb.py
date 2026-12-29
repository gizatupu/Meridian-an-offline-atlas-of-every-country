import json, os, requests

RAW = "/workspace/project/build/raw"
INDICATORS = {
    "roads_km": "IS.ROD.TOTL.KM",
    "rail_km": "IS.RRS.TOTL.KM",
    "airPassengers": "IS.AIR.PSGR",
    "containerTeu": "IS.SHP.GOOD.TU",
    "internetPct": "IT.NET.USER.ZS",
    "forestPct": "AG.LND.FRST.ZS",
    "arablePct": "AG.LND.ARBL.ZS",
    "urbanPct": "SP.URB.TOTL.IN.ZS",
    "lifeExp": "SP.DYN.LE00.IN",
    "literacy": "SE.ADT.LITR.ZS",
    "gdpPcPpp": "NY.GDP.PCAP.PP.CD",
    "electricityAccess": "EG.ELC.ACCS.ZS",
    "population": "SP.POP.TOTL",
    "landKm2": "AG.LND.TOTL.K2",
    "popGrowth": "SP.POP.GROW",
    "fertility": "SP.DYN.TFRT.IN",
    "co2Pc": "EN.ATM.CO2E.PC",
    "mobilePer100": "IT.CEL.SETS.P2",
}


def fetch(ind):
    path = f"{RAW}/wb_{ind}.json"
    if os.path.exists(path) and os.path.getsize(path) > 100:
        return json.load(open(path, encoding="utf-8-sig"))
    url = f"https://api.worldbank.org/v2/country/all/indicator/{ind}?format=json&per_page=20000"
    r = requests.get(url, timeout=120, headers={"User-Agent": "GeoAtlas/1.0"})
    r.raise_for_status()
    data = json.loads(r.content.decode("utf-8-sig"))
    json.dump(data, open(path, "w"))
    return data


def latest(data):
    out = {}
    if not isinstance(data, list) or len(data) < 2 or not data[1]:
        return out
    for row in data[1]:
        if row.get("value") is None:
            continue
        iso = row["countryiso3code"]
        year = int(row["date"])
        if iso not in out or year > out[iso][1]:
            out[iso] = (row["value"], year)
    return out


def main():
    values = {}
    for key, ind in INDICATORS.items():
        d = fetch(ind)
        latest_vals = latest(d)
        values[key] = latest_vals
        print(f"{key:18s} {ind:18s} countries={len(latest_vals)}")
    json.dump({k: {i: {"v": v, "y": y} for i, (v, y) in vals.items()} for k, vals in values.items()},
              open(f"{RAW}/wb_latest.json", "w"))
    print("saved")


if __name__ == "__main__":
    main()
