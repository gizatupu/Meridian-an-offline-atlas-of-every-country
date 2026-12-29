import json, re, os
RAW="/workspace/project/build/raw"; OUT="/workspace/project/web/data"
countries=json.load(open(f"{OUT}/countries.json"))
by3={c["iso3"]:c for c in countries}; by2={c["iso2"]:c for c in countries}
iso=json.load(open(f"{RAW}/wd_iso.json"))
qmap={}
for b in iso:
    q=b['c']['value'].split('/')[-1]
    i3=b.get('iso3',{}).get('value'); i2=b['iso2']['value']
    rec=by3.get(i3) or by2.get(i2)
    if rec: qmap.setdefault(q,rec["iso3"])
for fn in ["wd_parks_direct.json","wd_parks.json"]:
    rows=json.load(open(f"{RAW}/{fn}"))
    parks={}
    for b in rows:
        q=b['c']['value'].split('/')[-1]
        i3=qmap.get(q)
        if not i3: continue
        name=b['itemLabel']['value']
        m=re.match(r"Point\(([-\d.]+) ([-\d.]+)\)",b.get('coord',{}).get('value',''))
        if not m: continue
        lon,lat=float(m.group(1)),float(m.group(2))
        area=None
        if b.get('area'):
            try: area=float(b['area']['value'])
            except: pass
        year=None
        if b.get('inception'):
            y=re.match(r"(-?\d{3,4})",b['inception']['value'])
            if y: year=int(y.group(1))
        parks.setdefault(i3,[]).append({"name":name,"lat":round(lat,3),"lon":round(lon,3),
                                        "area":round(area) if area else None,"year":year})
    feats=json.load(open(f"{OUT}/features.json"))
    added=0
    for i3,lst in parks.items():
        if i3 not in feats: continue
        seen=set(); out=[]
        for p in sorted(lst,key=lambda x:(-(x["area"] or 0),x["name"])):
            k=p["name"].lower()
            if k in seen: continue
            seen.add(k); out.append(p)
        feats[i3]["parks"]=out[:16]; feats[i3]["parksTotal"]=len(out); added+=1
        if fn=="wd_parks.json" and "parks" not in feats[i3]:
            feats[i3]["parks"]=out[:16]; feats[i3]["parksTotal"]=len(out)
    json.dump(feats,open(f"{OUT}/features.json","w"),separators=(",",":"),ensure_ascii=False)
    print(fn,"countries with parks",added)
print("size MB",round(os.path.getsize(f"{OUT}/features.json")/1e6,2))
feats=json.load(open(f"{OUT}/features.json"))
for k in ["KEN","USA","AUS","TZA","IND"]:
    print(k,feats[k].get("parksTotal"),[p["name"] for p in feats[k].get("parks",[])][:5])
