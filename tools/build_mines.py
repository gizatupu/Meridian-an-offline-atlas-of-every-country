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
rows=json.load(open(f"{RAW}/wd_mines.json"))
mines={}
for b in rows:
    i3=qmap.get(b['c']['value'].split('/')[-1])
    if not i3: continue
    m=re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", b.get('coord',{}).get('value',''))
    if not m: continue
    name=b['itemLabel']['value']
    mat=b.get('materialLabel',{}).get('value')
    if mat and mat.startswith('Q'): mat=None
    mines.setdefault(i3,[]).append({"name":name,"lon":round(float(m.group(1)),3),"lat":round(float(m.group(2)),3),"material":mat})
feats=json.load(open(f"{OUT}/features.json"))
n=0
for i3,lst in mines.items():
    if i3 not in feats: continue
    seen=set(); out=[]
    for x in sorted(lst,key=lambda y:y["name"]):
        k=x["name"].lower()
        if k in seen: continue
        seen.add(k); out.append(x)
    feats[i3]["mines"]=out[:60]; n+=1
json.dump(feats,open(f"{OUT}/features.json","w"),separators=(",",":"),ensure_ascii=False)
print("countries with mines",n,"size MB",round(os.path.getsize(f"{OUT}/features.json")/1e6,2))
for k in ["KEN","ZAF","CHL","AUS","COD"]:
    print(k,len(feats[k].get("mines",[])),[m["name"] for m in feats[k].get("mines",[])[:4]])
