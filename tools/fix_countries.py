import json
OUT="/workspace/project/web/data"
raw=json.load(open("/workspace/project/build/raw/mledoze.json"))
by3={r.get("cca3"):r for r in raw}
cs=json.load(open(f"{OUT}/countries.json"))
def continent(r):
    reg=r.get("region") or ""
    sub=r.get("subregion") or ""
    if reg=="Americas":
        return "South America" if sub.startswith("South America") else "North America"
    if reg=="Antarctic": return "Antarctica"
    return reg or "Other"
n=0
for c in cs:
    r=by3.get(c["iso3"])
    if not r: continue
    c["continent"]=continent(r)
    c["borders"]=r.get("borders") or []
    c["flagEmoji"]=r.get("flag") or c.get("flagEmoji")
    ci=r.get("capitalInfo",{}).get("latlng")
    if ci and c.get("capital"):
        c["capital"]["coords"]=[ci[1],ci[0]]
    if r.get("latlng"): c["latlng"]=r["latlng"]
    cur=r.get("currencies") or {}
    c["currencies"]=[dict(code=k,**v) for k,v in cur.items()] if isinstance(cur,dict) else cur
    langs=r.get("languages") or {}
    c["languages"]=list(langs.values()) if isinstance(langs,dict) else langs
    c["tld"]=r.get("tld") or []
    c["callingCode"]=r.get("idd",{}).get("root","")+"".join(r.get("idd",{}).get("suffixes",[])[:1])
    c["drives"]=r.get("car",{}).get("side")
    c["areaKm2"]=r.get("area")
    c["timezones"]=r.get("timezones") or []
    n+=1
feats=json.load(open(f"{OUT}/features.json"))
for c in cs:
    if not c.get("capital"): continue
    f=feats.get(c["iso3"],{})
    cap=next((x for x in f.get("cities",[]) if x.get("capital")),None)
    if cap:
        c["capital"]["coords"]=[cap["lon"],cap["lat"]]
    elif c.get("latlng"):
        c["capital"]["coords"]=[c["latlng"][1],c["latlng"][0]]
json.dump(cs,open(f"{OUT}/countries.json","w"),ensure_ascii=False,separators=(",",":"))
print("patched",n)
from collections import Counter
print(Counter(c["continent"] for c in cs))
print([ (c["name"],c["continent"]) for c in cs if c["continent"] not in ("Africa","Asia","Europe","North America","South America","Oceania","Antarctica")][:10])
k=[x for x in cs if x["iso3"]=="KEN"][0]
print(k["continent"],k["borders"],k["capital"],k["currencies"],k["callingCode"],k["drives"])
