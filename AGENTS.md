# Repository notes for agents

Meridian — offline geography atlas. `web/` is the app, `android/` is the WebView shell,
`tools/` is the data pipeline, `build/` holds the signed APK.

## Commands

- Serve: `cd web && python3 -m http.server 12000` (public URL maps to port 12000)
- Build APK: `ANDROID_SDK_ROOT=/workspace/android-sdk ./tools/build_apk.sh`
- Screenshot QA: `chromium --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
  --window-size=1280,1200 --virtual-time-budget=6000 --screenshot=/tmp/x.png \
  "http://127.0.0.1:12000/?nosw=1&noboot=1#/c/KEN?tab=physical"`

`?noboot=1` skips the boot overlay, `?nosw=1` unregisters the service worker — both are needed
for deterministic screenshots.

## Data

`web/data/*.js` are plain script bundles that assign globals (`COUNTRY`, `FEAT`, `BIOME`,
`META`, map data). The app never `fetch()`es — this keeps `file://` loading inside the Android
WebView working. Do not convert these to JSON + fetch.

`data/features.json` carries `rivers`, `lakes`, `regions` (type + share), `peaks`, `cities`,
`parks`, `mines` per ISO3. `data/countries.json` carries `physical.minerals` already grouped by
category, plus the raw Factbook tree under `facts`.

## Gotchas

- **d8 + anonymous inner classes**: build-tools 34 `d8` crashes (`NullPointerException ...
  String.length()`) on anonymous classes compiled by JDK 21. Keep WebView callbacks in named
  classes (see `android/src/dev/meridian/atlas/AtlasClient.java`).
- **aapt2 link**: pass the compiled `res.zip` as a positional argument. With `-R` it is treated
  as an overlay and every resource fails with "does not override an existing resource".
- **Fixed nav on mobile**: `.topbar` uses `backdrop-filter`, which makes it the containing block
  for `position:fixed` descendants. The mobile bottom nav is a child, so the filter is disabled
  under `@media(max-width:860px)`.
- **Map projection**: Equal Earth in `web/js/map.js` negates Y (`return [x, -y]`) so screen space
  matches the ETOPO1 relief images; topo bounds are stored with flipped Y
  (`[b0, -b3, b2, -b1]`). Keep this consistent when touching projection code.
- **SVG text inherits `letter-spacing`**: `body{letter-spacing:-.005em}` computes to a px value
  that inherits into SVG `<text>` as *user units*, blowing labels apart. Reset it with
  `:where(.mapframe,.map-stage) svg text{letter-spacing:normal}` (`:where` keeps `.mlabel`
  overrides working).
- **Stroke widths are user units**: any stroke inside a viewBox-scaled SVG needs
  `vector-effect:non-scaling-stroke` or a width proportional to the viewBox, or it renders as a
  giant ring.
- **Label priority uses land area, not bbox area**: bbox area puts antimeridian-spanning
  territories (Kiribati, Fiji, NZ) first, so they win label slots at world zoom.
- **APK size**: `web/download/` holds the published APK; `build_apk.sh` deletes
  `android/assets/download` after syncing so the app does not nest a copy of itself.
- **Peaks need coordinates**: the features bundle derives summits from
  `build/raw/ne_10m_geography_regions_elevation_points.geojson`, which is sparse; it is topped up
  from Wikidata (summits >= 3,500 m plus each country's `P610` high point, keyed by `P297` ISO-2).
  Never merge low-elevation Wikidata hills unvetted — they carry bad elevations (e.g. Irish
  1,441 m "peaks"). Every peak must carry `lat`/`lon` or the locator draws NaN geometry.
- **Build tooling**: `tools/build_apk.sh` needs `javac` (JDK 17/21), `zip` and the SDK
  build-tools. On a fresh Debian image: `sudo apt-get update && sudo apt-get install -y
  openjdk-21-jdk-headless zip`.

## Signing

`android/meridian.keystore`, alias `meridian`, store/key password `meridian`. Reuse it for
updates or Android will refuse to install over the existing app.
