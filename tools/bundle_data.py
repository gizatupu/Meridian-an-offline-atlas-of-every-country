import json, os
OUT="/workspace/project/web/data"
def load(n):
    for ext in (".json",".geojson"):
        if os.path.exists(f"{OUT}/{n}{ext}"): return json.load(open(f"{OUT}/{n}{ext}"))
    raise FileNotFoundError(n)
countries=load("countries"); world=load("world"); features=load("features"); biomes=load("biomes")
bounds=load("bounds"); tb=load("topo_bounds"); rivers=load("rivers"); lakes=load("lakes")
labels=load("labels"); cities=load("cities")
meta={
 "generated":"2026-12",
 "countryCount":len(countries),
 "sovereignCount":sum(1 for c in countries if c.get("unMember")),
 "sources":[
  {"name":"CIA World Factbook","note":"Country profiles, geography, government, transport, economy","license":"Public domain","url":"https://www.cia.gov/the-world-factbook/"},
  {"name":"Natural Earth","note":"Boundaries, rivers, lakes, physical labels, populated places","license":"Public domain","url":"https://www.naturalearthdata.com/"},
  {"name":"ETOPO1 (NOAA/NCEI)","note":"Global 1-arc-minute elevation for shaded relief","license":"Public domain","url":"https://www.ngdc.noaa.gov/mgg/global/"},
  {"name":"RESOLVE Ecoregions 2017","note":"Biome and ecoregion classification","license":"CC BY 4.0","url":"https://ecoregions.appspot.com/"},
  {"name":"Wikidata","note":"National parks, high summits and national high points","license":"CC0","url":"https://www.wikidata.org/"},
  {"name":"World Bank","note":"Gap-filling development indicators","license":"CC BY 4.0","url":"https://data.worldbank.org/"},
  {"name":"mledoze/countries","note":"ISO codes, currencies, languages, calling codes","license":"ODbL","url":"https://github.com/mledoze/countries"},
  {"name":"flagcdn.com","note":"Country flags","license":"Public domain","url":"https://flagcdn.com/"}
 ],
 "continents":{
  "Africa":{"color":"#C2552F","blurb":"Rift valleys, great rivers and the world's largest hot desert."},
  "Asia":{"color":"#A8762A","blurb":"The highest mountains, deepest trenches and widest steppes."},
  "Europe":{"color":"#2F5D62","blurb":"Peninsulas, fjords, alpine ranges and ancient coastlines."},
  "North America":{"color":"#7B3F61","blurb":"From Arctic tundra to tropical rainforest and canyon country."},
  "South America":{"color":"#3D6B45","blurb":"Andes, Amazon, pampas and the driest desert on Earth."},
  "Oceania":{"color":"#4A6E8A","blurb":"Island arcs, coral seas and vast arid interiors."},
  "Antarctica":{"color":"#5C7A8A","blurb":"Ice sheets, polar deserts and the coldest continent."}
 }
}
def dump(name,key,val):
    s=json.dumps(val,separators=(",",":"),ensure_ascii=False)
    open(f"{OUT}/{name}.js","w").write(f"window.ATLAS=window.ATLAS||{{}};window.ATLAS.{key}={s};\n")
    print(name, round(os.path.getsize(f"{OUT}/{name}.js")/1e6,2),"MB")
dump("meta","meta",meta)
dump("world","world",world)
dump("countries","countries",countries)
dump("features","features",features)
dump("biomes","biomes",biomes)
dump("mapdata","mapdata",{"bounds":bounds,"topoBounds":tb,"rivers":rivers,"lakes":lakes,"labels":labels,"cities":cities})
