# Meridian — an offline atlas of every country

Meridian is a country-by-country geography atlas that runs entirely offline: in a browser as a
PWA, and on Android as a single APK. It bundles 250 country profiles, vector boundaries, relief
maps, biome composition, physical features, minerals and mines, transport networks, cities,
national parks, government, economy and a field-test quiz.

Everything is local — no API keys, no CDN, no network calls at runtime.

## What is inside

| Category | What you get |
| --- | --- |
| **Physical geography** | Terrain, climate, highest/lowest/mean elevation, coastline, rivers, lakes, watersheds, aquifers, landforms (ranges, plateaus, basins, valleys, deserts, wetlands), peaks with elevations |
| **Biomes & land cover** | Biome share per country measured from RESOLVE Ecoregions 2017, forest/arable/pasture/other split, biome explanations |
| **Minerals** | Natural resources grouped into energy, base & industrial metals, industrial & agricultural minerals, biological & water resources; named mines and mining districts with commodity |
| **Maps** | Global political / physical / biome / relief map, per-country relief + vector overlay, locator maps, thematic layers (rivers, parks, mines, cities) |
| **Transport** | Railways, roadways, airports, ports, waterways, merchant fleet, air passengers, container traffic, mobile lines |
| **Cities & parks** | Largest cities with population and coordinates; national parks with area and UNESCO status |
| **People & government** | Population, age structure, languages, religions, urbanisation, capital, government type, executive/legislative/judiciary, anthem (title, authors, adoption history), independence, flag meaning |
| **Economy & energy** | GDP, GDP per capita, sector split, exports/imports, electricity, CO₂ |
| **Learn** | Ten-question field test with seven modes (capitals, flags, continents, high points, anthems, parks, currencies), instant explanations, progress tracking, explored-country log |
| **Compare** | Any two countries side by side with percentile radar across eight axes |

## Run it on the web

```bash
npm start          # node tools/serve.js — static server on http://127.0.0.1:12000
```

No build step: `tools/serve.js` serves `web/` directly and exposes the APK at
`/download/Meridian-1.3.0.apk`. Any static server works too (`cd web && python3 -m http.server 12000`).

The service worker (`web/sw.js`) caches the bundle, so after the first load the atlas works
offline in the browser too.

## Install the Android app

`build/Meridian-1.3.0.apk` (13 MB, signed, minSdk 21, targetSdk 34).

```bash
adb install -r build/Meridian-1.3.0.apk
```

Or copy the APK to a phone and open it (allow "install unknown apps" for your file manager).
It is also served at `web/download/Meridian-1.3.0.apk` for download from the web build.

## Rebuild the APK

The Android project is a hand-rolled WebView shell — no Gradle needed, just the SDK
build-tools plus `javac` (JDK 17/21) and `zip`:

```bash
ANDROID_SDK_ROOT=/workspace/android-sdk ./tools/build_apk.sh
```

The script syncs `web/` into `android/assets/`, compiles resources with `aapt2`, dexes with
`d8`, aligns with `zipalign` and signs with `android/meridian.keystore`
(password `meridian`, alias `meridian`).

## Rebuild the data

`tools/` holds the Python pipeline that produced `web/data/*.js`:

```bash
python3 tools/build_geo.py      # boundaries, labels, bounds
python3 tools/build_topo.py     # relief imagery from ETOPO1
python3 tools/build_features.py # rivers, lakes, peaks, regions, parks, mines
python3 tools/build_biomes.py   # biome share per country
python3 tools/bundle_data.py    # merge into the compact JS bundles the app reads
```

## Sources

CIA World Factbook (public domain) · Natural Earth (public domain) · NOAA ETOPO1 (public
domain) · RESOLVE Ecoregions 2017 (CC BY 4.0) · Wikidata (CC0) · World Bank (CC BY 4.0) ·
flagcdn.com · mledoze/countries (ODbL). Typefaces: Bodoni Moda, Newsreader, Archivo, Space Mono (all SIL OFL, self-hosted in `web/assets/fonts`)
(SIL OFL).

Borders are drawn for cartographic convenience and do not imply endorsement of any claim.

## Layout

```
web/            offline app (index.html, js/, css/, data/, assets/, sw.js)
android/        WebView shell: manifest, MainActivity, resources, keystore
tools/          data pipeline + build_apk.sh
build/          signed APK output
```
