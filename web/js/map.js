/* Meridian map engine — Equal Earth projection, vector layers, thematic shading */
(function () {
  const A = window.ATLAS || {};
  const WORLD = A.world, FEATS = A.features || {}, BIO = A.biomes || { countries: {} };
  const MD = A.mapdata || { bounds: {}, topoBounds: {}, rivers: { features: [] }, lakes: { features: [] }, labels: [], cities: [] };
  const COUNTRIES = A.countries || [];

  const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
  const RAD = Math.PI / 180;

  function project(lon, lat) {
    lon = +lon; lat = +lat;
    if (!isFinite(lon) || !isFinite(lat)) return [NaN, NaN];
    const l = lon * RAD;
    const t = Math.asin(M * Math.sin(lat * RAD));
    const t2 = t * t, t6 = t2 * t2 * t2;
    const x = l * Math.cos(t) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
    const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
    return [x, -y];
  }
  const XB = project(180, 0)[0];
  const YB = -project(0, 90)[1];

  const okPt = p => p && isFinite(p[0]) && isFinite(p[1]);
  function tooltip(node, text) {
    if (!text) return node;
    const t = document.createElementNS(NS, "title");
    t.textContent = text;
    node.appendChild(t);
    return node;
  }

  function ringPath(ring) {
    let d = "";
    for (let i = 0; i < ring.length; i++) {
      const p = project(ring[i][0], ring[i][1]);
      d += (i ? "L" : "M") + p[0].toFixed(4) + " " + p[1].toFixed(4);
    }
    return d + "Z";
  }
  function linePath(coords) {
    return coords.map((c, i) => { const p = project(c[0], c[1]); return (i ? "L" : "M") + p[0].toFixed(4) + " " + p[1].toFixed(4); }).join("");
  }
  function geomPath(g) {
    if (!g) return "";
    if (g.type === "Polygon") return g.coordinates.map(ringPath).join("");
    if (g.type === "MultiPolygon") return g.coordinates.map(p => p.map(ringPath).join("")).join("");
    if (g.type === "LineString") return linePath(g.coordinates);
    if (g.type === "MultiLineString") return g.coordinates.map(linePath).join("");
    return "";
  }

  const BY3 = {};
  COUNTRIES.forEach(c => { BY3[c.iso3] = c; });

  const GEO = [];
  (WORLD.features || []).forEach(f => {
    const p = f.properties;
    const d = geomPath(f.geometry);
    if (!d) return;
    const [x0, y0] = project(p.bbox[0], p.bbox[1]);
    const [x1, y1] = project(p.bbox[2], p.bbox[3]);
    // Projected y is negated, so the south edge (lat bbox[1]) has the larger y.
    const bb = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
    GEO.push({
      iso3: p.iso3, iso2: p.iso2, name: p.name, d,
      bbox: bb,
      lonlat: p.bbox,
      label: project(p.label[0], p.label[1]),
      continent: (BY3[p.iso3] && BY3[p.iso3].continent) || p.continent,
      area: (BY3[p.iso3] && +BY3[p.iso3].areaKm2) || (bb[2] - bb[0]) * (bb[3] - bb[1]),
      country: BY3[p.iso3] || null
    });
  });
  const GEO_BY3 = {};
  GEO.forEach(g => { if (g.iso3) GEO_BY3[g.iso3] = g; });
  const LABEL_ORDER = GEO.filter(g => g.country).sort((a, b) => b.area - a.area);

  const CONTINENT_COLORS = {};
  Object.entries((A.meta && A.meta.continents) || {}).forEach(([k, v]) => { CONTINENT_COLORS[k] = v.color; });
  CONTINENT_COLORS["Seven seas (open ocean)"] = "#7c8b93";

  /* ---------- scales ---------- */
  const RAMPS = {
    warm: ["#EDE3C9", "#E9CD93", "#DCA65E", "#C86B3C", "#A83E1E", "#6E2413"],
    cool: ["#E4E8DC", "#B9D2C7", "#7FB2A6", "#3F8478", "#1F5A55", "#123834"]
  };
  function hex2rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function rampColor(ramp, t) {
    t = Math.max(0, Math.min(1, t));
    const c = RAMPS[ramp] || RAMPS.warm;
    const seg = t * (c.length - 1), i = Math.min(c.length - 2, Math.floor(seg)), f = seg - i;
    const a = hex2rgb(c[i]), b = hex2rgb(c[i + 1]);
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
  }

  const fmt = (n, d = 0) => n == null ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d });
  const compact = n => {
    if (n == null) return "—";
    const a = Math.abs(n);
    if (a >= 1e12) return (n / 1e12).toFixed(2).replace(/\.00$/, "") + "T";
    if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.00$/, "") + "B";
    if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(Math.round(n));
  };

  const METRICS = {
    population: { label: "Population", get: c => c.stats.population, fmt: compact, scale: "log", ramp: "warm", unit: "people" },
    density: { label: "Population density", get: c => c.stats.density, fmt: v => fmt(v, 0), scale: "log", ramp: "warm", unit: "people / km²" },
    area: { label: "Land area", get: c => c.stats.areaKm2, fmt: v => compact(v) + " km²", scale: "log", ramp: "warm", unit: "km²" },
    gdpPc: { label: "GDP per person", get: c => c.stats.gdpPc, fmt: v => "$" + fmt(v, 0), scale: "log", ramp: "cool", unit: "US$ / person" },
    lifeExp: { label: "Life expectancy", get: c => c.stats.lifeExp, fmt: v => fmt(v, 1) + " yrs", scale: "linear", ramp: "cool", unit: "years" },
    forestPct: { label: "Forest cover", get: c => c.stats.forestPct, fmt: v => fmt(v, 1) + "%", scale: "linear", ramp: "cool", unit: "% of land" },
    urbanPct: { label: "Urban population", get: c => c.stats.urbanPct, fmt: v => fmt(v, 1) + "%", scale: "linear", ramp: "warm", unit: "% of people" },
    literacy: { label: "Literacy", get: c => c.stats.literacy, fmt: v => fmt(v, 1) + "%", scale: "linear", ramp: "cool", unit: "% of adults" },
    medianAge: { label: "Median age", get: c => c.stats.medianAge, fmt: v => fmt(v, 1) + " yrs", scale: "linear", ramp: "warm", unit: "years" },
    internetPct: { label: "Internet users", get: c => c.stats.internetPct, fmt: v => fmt(v, 1) + "%", scale: "linear", ramp: "cool", unit: "% of people" },
    electricityAccess: { label: "Electricity access", get: c => c.stats.electricityAccess, fmt: v => fmt(v, 1) + "%", scale: "linear", ramp: "warm", unit: "% of people" },
    fertility: { label: "Fertility rate", get: c => c.stats.fertility, fmt: v => fmt(v, 2), scale: "linear", ramp: "warm", unit: "births / woman" },
    popGrowth: { label: "Population growth", get: c => c.stats.popGrowth, fmt: v => (v > 0 ? "+" : "") + fmt(v, 2) + "%", scale: "linear", ramp: "warm", unit: "% / year" }
  };

  function domain(metric) {
    const vals = COUNTRIES.map(c => metric.get(c)).filter(v => v != null && isFinite(v));
    return { lo: Math.min(...vals), hi: Math.max(...vals) };
  }

  /* ---------- svg helpers ---------- */
  const NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function group(parent, cls) { return el("g", cls ? { class: cls } : null, parent); }

  class AtlasMap {
    constructor(svg, opts = {}) {
      this.svg = svg;
      this.opts = opts;
      this.base = "political";
      this.layers = Object.assign({ rivers: true, lakes: true, labels: true, cities: false, parks: false, mines: false, borders: true, graticule: true }, opts.layers || {});
      this.vb = { x: -XB, y: -YB / 2, w: 2 * XB, h: YB };
      this.metric = null;
      this.selected = null;
      this.focusIso = null;
      this.onSelect = opts.onSelect || null;
      this.onHover = opts.onHover || null;
      this.onLayer = opts.onLayer || null;
      this.build();
      this.bind();
      this.fit(false);
    }

    build() {
      const svg = this.svg;
      svg.setAttribute("viewBox", `${-XB} ${-YB} ${2 * XB} ${2 * YB}`);
      svg.setAttribute("preserveAspectRatio", "none");
      this.root = group(svg, "root");

      // A hairline plate around the projection: on tall screens the world view
      // leaves margin above and below, and the frame makes that read as a plate.
      el("rect", {
        x: -XB, y: -YB, width: 2 * XB, height: 2 * YB,
        class: "worldframe", "vector-effect": "non-scaling-stroke"
      }, this.root);

      this.gRat = group(this.root, "graticule");
      for (let lon = -150; lon <= 150; lon += 30) {
        const pts = [];
        for (let lat = -85; lat <= 85; lat += 5) pts.push(project(lon, lat));
        el("path", { d: pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(3) + " " + p[1].toFixed(3)).join(""), class: "grat" }, this.gRat);
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        const pts = [];
        for (let lon = -180; lon <= 180; lon += 5) pts.push(project(lon, lat));
        el("path", { d: pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(3) + " " + p[1].toFixed(3)).join(""), class: "grat" }, this.gRat);
      }

      // Rasters carry no href until their base map is shown, so a political map
      // never pays for decoding a 4200 px world image.
      this.imgRelief = el("image", {
        x: -XB, y: -YB, width: 2 * XB, height: 2 * YB,
        preserveAspectRatio: "none", opacity: 0
      }, this.root);
      this.imgBiome = el("image", {
        x: -XB, y: -YB, width: 2 * XB, height: 2 * YB,
        preserveAspectRatio: "none", opacity: 0
      }, this.root);
      // Country-scale terrain: one 820 px raster per country instead of a huge upscale.
      this.imgTopo = el("image", {
        x: 0, y: 0, width: 0, height: 0,
        preserveAspectRatio: "none", opacity: 0
      }, this.root);

      this.gLakes = group(this.root, "lakes");
      (MD.lakes.features || []).forEach(f => {
        const d = geomPath(f.geometry);
        if (d) el("path", { d, class: "mlake" }, this.gLakes);
      });

      this.gCountries = group(this.root, "countries");
      this.paths = {};
      GEO.forEach(g => {
        const p = el("path", { d: g.d, class: "mcountry" + (g.country ? "" : " nodata"), "data-iso3": g.iso3 || "" }, this.gCountries);
        if (g.iso3) this.paths[g.iso3] = p;
      });

      this.gRivers = group(this.root, "rivers");
      (MD.rivers.features || []).forEach(f => {
        const d = geomPath(f.geometry);
        if (!d) return;
        const rank = (f.properties && f.properties.rank) || 5;
        el("path", { d, class: "mriver", "stroke-width": rank <= 3 ? 1.4 : rank <= 6 ? 0.9 : 0.55, opacity: rank <= 3 ? 0.95 : 0.7, "vector-effect": "non-scaling-stroke" }, this.gRivers);
      });

      this.gParks = group(this.root, "parks");
      this.gMines = group(this.root, "mines");
      this.gLabels = group(this.root, "labels");
      this.gCities = group(this.root, "cities");
      this.gCountryLabels = group(this.root, "countrylabels");

      this.gLabels.style.display = "none";
      this.gCities.style.display = "none";
      this.gParks.style.display = "none";
      this.gMines.style.display = "none";
      this.gRivers.style.display = "none";

      this.cLabels = [];
      LABEL_ORDER.forEach((g, i) => {
        const t = el("text", {
          x: g.label[0], y: g.label[1], class: "mlabel", "text-anchor": "middle",
          "data-iso3": g.iso3, style: "pointer-events:none;font-weight:600;letter-spacing:.08em"
        }, this.gCountryLabels);
        t.textContent = g.name.toUpperCase();
        this.cLabels.push({ node: t, rank: i, area: g.area, g, txt: g.name.toUpperCase() });
      });

      this.pLabels = [];
      (MD.labels || []).forEach(l => {
        const p = project(l.lon, l.lat);
        if (Math.abs(p[0]) > XB || Math.abs(p[1]) > YB) return;
        const cls = l.type === "peak" ? "mlabel peak" : /Desert/i.test(l.type || "") ? "mlabel desert" : /Range|mtn|Mountain/i.test(l.type || "") ? "mlabel mountain" : "mlabel";
        const t = el("text", { x: p[0], y: p[1], class: cls, "text-anchor": "middle" }, this.gLabels);
        const txt = l.type === "peak" ? `${l.name} ${l.m || ""}`.trim() : l.name;
        t.textContent = txt;
        tooltip(t, l.m ? `${l.name} — ${l.m} m` : `${l.name}${l.type ? " — " + l.type : ""}`);
        this.pLabels.push({ node: t, x: p[0], y: p[1], type: l.type, name: l.name, m: l.m || 0, txt });
      });

      this.cityNodes = [];
      (MD.cities || []).forEach(c => {
        const p = project(c.lon, c.lat);
        if (!okPt(p) || Math.abs(p[0]) > XB || Math.abs(p[1]) > YB) return;
        const dot = el("circle", { cx: p[0], cy: p[1], r: 0.004, class: "mcity" + (c.cap ? " cap" : "") }, this.gCities);
        tooltip(dot, `${c.name}${c.pop ? " · " + compact(c.pop) : ""}${c.cap ? " · capital" : ""}`);
        const lab = el("text", { x: p[0] + 0.006, y: p[1] + 0.004, class: "mcity-label" }, this.gCities);
        lab.textContent = c.name;
        this.cityNodes.push({ dot, lab, x: p[0], y: p[1], pop: c.pop || 0, cap: c.cap });
      });

      this.parkNodes = [];
      Object.entries(FEATS).forEach(([iso3, f]) => {
        (f.parks || []).forEach(pk => {
          if (pk.lat == null || pk.lon == null) return;
          const p = project(pk.lon, pk.lat);
          if (!okPt(p)) return;
          const dot = el("circle", { cx: p[0], cy: p[1], r: 0.005, class: "mpark" }, this.gParks);
          tooltip(dot, `${pk.name} · ${iso3}`);
          this.parkNodes.push({ dot, x: p[0], y: p[1], name: pk.name });
        });
      });

      this.mineNodes = [];
      Object.entries(FEATS).forEach(([iso3, f]) => {
        (f.mines || []).forEach(m => {
          const p = project(m.lon, m.lat);
          if (!okPt(p)) return;
          const dot = el("circle", { cx: p[0], cy: p[1], r: 0.004, class: "mmine" }, this.gMines);
          tooltip(dot, `${m.name}${m.material ? " — " + m.material : ""} · ${iso3}`);
          this.mineNodes.push({ dot, x: p[0], y: p[1], name: m.name });
        });
      });

      this.applyLayers();
    }

    applyLayers() {
      const L = this.layers;
      this.gRivers.style.display = L.rivers ? "" : "none";
      this.gLakes.style.display = L.lakes ? "" : "none";
      this.gLabels.style.display = L.labels ? "" : "none";
      this.gCities.style.display = L.cities ? "" : "none";
      this.gParks.style.display = L.parks ? "" : "none";
      this.gMines.style.display = L.mines ? "" : "none";
      this.gRat.style.display = L.graticule ? "" : "none";
      this.gCountryLabels.style.display = L.labels ? "" : "none";
      if (this.gCountries) this.gCountries.style.display = L.borders ? "" : "none";
      this._rs = null;
      this.rescale();
    }

    setBase(key) {
      this.base = key;
      this.svg.dataset.base = key;
      const isImg = key === "terrain" || key === "biomes";
      if (key === "terrain" || key === "physical") this.loadWorldRelief();
      if (key === "biomes") this.loadBiome();
      this.imgRelief.setAttribute("opacity", key === "terrain" ? 1 : key === "physical" ? 0.45 : 0);
      this.imgBiome.setAttribute("opacity", key === "biomes" ? 1 : 0);
      this.raster();
      this.metric = METRICS[key] ? METRICS[key] : null;

      if (this.metric) {
        const d = domain(this.metric);
        const log = this.metric.scale === "log";
        const lo = log ? Math.log10(Math.max(1e-6, d.lo)) : d.lo;
        const hi = log ? Math.log10(Math.max(1e-6, d.hi)) : d.hi;
        Object.entries(this.paths).forEach(([iso3, p]) => {
          const c = BY3[iso3];
          const v = c ? this.metric.get(c) : null;
          if (v == null || !isFinite(v)) { p.style.fill = ""; p.classList.add("nodata"); return; }
          p.classList.remove("nodata");
          const t = log ? (Math.log10(Math.max(1e-6, v)) - lo) / (hi - lo) : (v - lo) / (hi - lo);
          p.style.fill = rampColor(this.metric.ramp, t);
        });
        this.gCountryLabels.style.display = "none";
      } else if (key === "political") {
        Object.entries(this.paths).forEach(([iso3, p]) => {
          const c = BY3[iso3];
          const col = c ? CONTINENT_COLORS[c.continent] : "#b9b09c";
          p.style.fill = col || "#d9d0bb";
          p.style.fillOpacity = 0.62;
        });
        this.gCountryLabels.style.display = this.layers.labels ? "" : "none";
      } else {
        Object.entries(this.paths).forEach(([iso3, p]) => {
          p.style.fill = isImg ? "transparent" : "";
          p.style.fillOpacity = "";
        });
        // Relief and biome rasters read better with a single name, not a wall of them.
        this.gCountryLabels.style.display = this.layers.labels && this.focusIso ? "" : "none";
      }
      if (this.selected && this.paths[this.selected]) this.paths[this.selected].classList.add("sel");
      if (key === "terrain" && this.focusIso && (MD.topoBounds || {})[this.focusIso]) this.flyToISO(this.focusIso);
      if (this.onLayer) this.onLayer(key, this.metric ? domain(this.metric) : null);
    }

    setMetric(key) { this.setBase(key); }

    loadWorldRelief() {
      if (this.imgRelief.getAttribute("href")) return;
      // Phones never show more than ~1200 device pixels of world map, so the
      // half-size raster is indistinguishable there and decodes four times faster.
      const px = (this.svg.clientWidth || 1000) * (window.devicePixelRatio || 1);
      this.imgRelief.setAttribute("href", px < 2400 ? "assets/maps/relief-small.jpg" : "assets/maps/relief.jpg");
    }

    loadBiome() {
      if (!this.imgBiome.getAttribute("href")) this.imgBiome.setAttribute("href", "assets/maps/biomes.png");
    }

    /* Share of the view a country raster covers, or 0 when it does not span the
       view centre — padded boxes overlap, so the centre decides which one is meant. */
    topoCoverage(iso, v) {
      const b = (MD.topoBounds || {})[iso];
      if (!b || b[2] - b[0] > 0.62) return 0;
      const x0 = b[0], x1 = b[2], y0 = -b[3], y1 = -b[1];
      const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
      if (cx < x0 || cx > x1 || cy < y0 || cy > y1) return 0;
      const ox = Math.min(x1, v.x + v.w) - Math.max(x0, v.x);
      const oy = Math.min(y1, v.y + v.h) - Math.max(y0, v.y);
      return ox > 0 && oy > 0 ? (ox * oy) / (v.w * v.h) : 0;
    }

    /* Sharpest country raster for the view: the focused country first, then the
       smallest box that covers every pixel of the screen. Requiring full coverage
       keeps the sharp raster and the soft world image from meeting inside the
       viewport, which showed up as a blur line on phones. */
    topoAt(v) {
      const TB = MD.topoBounds || {};
      if (this.focusIso && this.topoCoverage(this.focusIso, v) >= 0.995) return this.focusIso;
      let best = null, bestArea = Infinity;
      for (const iso in TB) {
        if (this.topoCoverage(iso, v) < 0.995) continue;
        const b = TB[iso];
        const area = (b[2] - b[0]) * (b[3] - b[1]);
        if (area < bestArea) { bestArea = area; best = iso; }
      }
      return best;
    }

    raster() {
      const iso = this.base === "terrain" && this.vb.w < 0.9 ? this.topoAt(this.vb) : null;
      if (iso && this._topoIso !== iso) {
        const b = MD.topoBounds[iso];
        this._topoIso = iso;
        this.imgTopo.setAttribute("href", `assets/maps/topo/${iso}.jpg`);
        this.imgTopo.setAttribute("x", b[0]);
        this.imgTopo.setAttribute("y", -b[3]);
        this.imgTopo.setAttribute("width", b[2] - b[0]);
        this.imgTopo.setAttribute("height", b[3] - b[1]);
      }
      this.imgTopo.setAttribute("opacity", iso ? 1 : 0);
      this._topoOn = !!iso;
    }

    fit(animate = true) {
      const w = 2 * XB, h = this.heightFor(w);
      this.animateTo({ x: -XB, y: -h / 2, w, h }, animate);
    }

    flyToISO(iso3, pad = 1.25, animate = true) {
      const g = GEO_BY3[iso3];
      if (!g) return false;
      const tb = this.base === "terrain" ? (MD.topoBounds || {})[iso3] : null;
      // Terrain prefers a view that sits wholly inside the country raster: the
      // sharp image then covers the frame and no blur line is visible. Wide
      // countries on tall screens cannot manage that, so they keep the world image.
      if (tb) {
        const v = this.fitCandidate(g.bbox, 1.06);
        if (this.viewInside(tb, v)) { this.animateTo(v, animate); return true; }
      }
      return this.flyToBBox(g.bbox, pad, animate);
    }

    /* View that frames a bbox with the current element aspect, growing the shorter
       side so nothing is cropped. */
    fitCandidate(b, pad = 1.2) {
      const bw = Math.max(b[2] - b[0], 2 * XB / 400), bh = Math.max(b[3] - b[1], 2 * XB / 400);
      const ar = this.aspect();
      let w = bw * pad, h = bh * pad;
      if (w / h < ar) w = h * ar; else h = w / ar;
      return { x: (b[0] + b[2]) / 2 - w / 2, y: (b[1] + b[3]) / 2 - h / 2, w, h };
    }

    viewInside(tb, v) {
      return v.x >= tb[0] && v.x + v.w <= tb[2] && v.y >= -tb[3] && v.y + v.h <= -tb[1];
    }

    flyToBBox(b, pad = 1.2, animate = true) {
      if (!b || !b.every(v => isFinite(v))) return false;
      const bw = Math.max(b[2] - b[0], 2 * XB / 400), bh = Math.max(b[3] - b[1], 2 * XB / 400);
      const ar = this.aspect();

      let w = bw * pad, h = bh * pad;
      if (w / h < ar) w = h * ar; else h = w / ar;
      const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
      this.animateTo({ x: cx - w / 2, y: cy - h / 2, w, h }, animate);
      return true;
    }

    aspect() {
      const r = this.svg.getBoundingClientRect();
      return r.width && r.height ? r.width / r.height : 1.7;
    }

    /* The viewBox follows the element's own aspect so the projection stays
       undistorted and nothing is letterboxed. On a phone that means a tall view,
       on a desktop a wide one; the map fills the frame either way. */
    heightFor(w) {
      return w / this.aspect();
    }

    animateTo(target, animate = true) {
      this.clampView(target);
      if (!animate) { this.setView(target); return; }
      const from = { ...this.vb };
      const t0 = performance.now(), dur = 620;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - k, 3);
        const v = {
          x: from.x + (target.x - from.x) * e,
          y: from.y + (target.y - from.y) * e,
          w: from.w + (target.w - from.w) * e,
          h: from.h + (target.h - from.h) * e
        };
        this.setView(v);
        if (k < 1) requestAnimationFrame(step); else this.rescale();
      };
      requestAnimationFrame(step);
    }

    setView(v) {
      this.vb = v;
      const h = this.heightFor(v.w);
      if (Math.abs(h - v.h) > v.h * 1e-4) { v.h = h; }
      this.svg.setAttribute("viewBox", `${v.x} ${v.y} ${v.w} ${v.h}`);
      const k = `${Math.round(v.x * 60)},${Math.round(v.y * 60)},${Math.round(v.w * 60)}`;
      if (k !== this._rk) { this._rk = k; this.raster(); }
      this.rescale();
    }

    clampView(v) {
      if (!isFinite(v.w) || v.w <= 0) v.w = 2 * XB;
      v.w = Math.max(2 * XB / 240, Math.min(2 * XB, v.w));
      v.h = this.heightFor(v.w);
      const slack = 0.08;
      const minX = -XB - slack, maxX = XB - v.w + slack;
      let minY = -YB - slack, maxY = YB - v.h + slack;
      if (minY > maxY) { minY = maxY = (minY + maxY) / 2; }
      if (!isFinite(v.x)) v.x = (minX + maxX) / 2;
      if (!isFinite(v.y)) v.y = (minY + maxY) / 2;
      v.x = Math.min(maxX, Math.max(minX, v.x));
      v.y = Math.min(maxY, Math.max(minY, v.y));
    }

    rescale() {
      // The element can change shape (rotation, split screen) without a view change.
      const h = this.heightFor(this.vb.w);
      if (Math.abs(h - this.vb.h) > this.vb.h * 1e-4) {
        this.vb.h = h;
        this.svg.setAttribute("viewBox", `${this.vb.x} ${this.vb.y} ${this.vb.w} ${this.vb.h}`);
        this._rs = null;
      }
      const w = this.vb.w;
      const s = w / (2 * XB);
      // Labels keep a constant on-screen size: sizes are set in user units from the
      // current pixels-per-unit, so phones and desktops both get readable type.
      const px = this.svg.clientWidth || 1000;
      const u = w / px;
      if (this._rs === s && this._rp === px) return;
      this._rs = s;
      this._rp = px;
      const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
      const fsC = clamp(px * 0.0115, 9.5, 15) * u;
      const fsL = clamp(px * 0.0098, 8.5, 13) * u;
      const fsCity = clamp(px * 0.009, 8, 12) * u;
      this._fsC = fsC;
      this._fsL = fsL;
      this.gCountryLabels.setAttribute("font-size", fsC.toFixed(5));
      this.gCountryLabels.setAttribute("letter-spacing", (fsC * 0.14).toFixed(5));
      this.gLabels.setAttribute("font-size", fsL.toFixed(5));
      this.gCities.setAttribute("font-size", fsCity.toFixed(5));
      this.gCities.setAttribute("font-weight", "600");
      this.cityNodes.forEach(n => n.dot.setAttribute("r", (3.2 * u).toFixed(5)));
      this.parkNodes.forEach(n => n.dot.setAttribute("r", (3.4 * u).toFixed(5)));
      this.mineNodes.forEach(n => n.dot.setAttribute("r", (2.8 * u).toFixed(5)));
      // s == 1 at world view; detail labels appear as you zoom in, coarse ones drop out.
      const peakCands = [], coarseBoxes = [];
      this.pLabels.forEach(n => {
        if (n.type === "peak") {
          const inRange = s < 0.42 && (s < 0.2 || n.m >= 2000);
          n.node.style.display = "none";
          if (inRange) peakCands.push(n);
          return;
        }
        // s is the viewport width relative to the world, so a smaller s means a closer zoom.
        let show;
        switch (n.type) {
          case "waterfall": show = s < 0.35; break;
          case "cape": show = s < 0.18; break;
          case "island": show = s < 0.15; break;
          case "island group": show = s < 0.15; break;
          case "pole": show = true; break;
          default: show = s < 0.6;
        }
        n.node.style.display = show ? "" : "none";
        if (show) coarseBoxes.push(n);
      });
      this.cityNodes.forEach(n => {
        const show = w < 1.15 && n.pop > (w < 0.5 ? 300000 : 1500000);
        n.dot.style.display = show ? "" : "none";
        n.lab.style.display = show ? "" : "none";
      });
      const maxLabels = Math.round(16 + 230 * Math.pow(1 - s, 1.5));
      const fs = this._fsC, placed = [];
      const inView = (x, y) => x > this.vb.x && x < this.vb.x + this.vb.w && y > this.vb.y && y < this.vb.y + this.vb.h;
      coarseBoxes.forEach(n => {
        const txt = n.txt || "";
        const bw = txt.length * this._fsL * 0.56, bh = this._fsL * 1.15;
        const box = [n.x - bw / 2, n.y - bh / 2, n.x + bw / 2, n.y + bh / 2];
        if (box[0] < this.vb.x || box[2] > this.vb.x + this.vb.w) { n.node.style.display = "none"; return; }
        placed.push(box);
      });
      const sole = this.base === "political" ? null : this.focusIso;
      this.cLabels.forEach(l => { l.node.style.display = "none"; });
      [...this.cLabels].sort((a, b) => a.rank - b.rank).forEach(l => {
        if (sole && l.g.iso3 !== sole) return;
        if (l.rank >= maxLabels) return;
        const txt = l.txt || "";
        const x = +l.node.getAttribute("x"), y = +l.node.getAttribute("y");
        if (!inView(x, y)) return;
        const bw = txt.length * fs * 0.8, bh = fs * 1.2;
        const box = [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2];
        if (box[0] < this.vb.x || box[2] > this.vb.x + this.vb.w) return;
        if (placed.some(p => !(box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3]))) return;
        placed.push(box);
        l.node.style.display = "";
      });
      // Summits: highest first, dropped when they collide with each other or a country name.
      peakCands.sort((a, b) => b.m - a.m);
      const peakCap = s < 0.1 ? 60 : s < 0.2 ? 26 : 12;
      let peakShown = 0;
      for (const n of peakCands) {
        if (peakShown >= peakCap) break;
        if (!inView(n.x, n.y)) continue;
        const txt = n.txt || "";
        const pf = this._fsL, bw = txt.length * pf * 0.56, bh = pf * 1.15;
        const box = [n.x - bw / 2, n.y - bh / 2, n.x + bw / 2, n.y + bh / 2];
        if (box[0] < this.vb.x || box[2] > this.vb.x + this.vb.w) continue;
        if (placed.some(p => !(box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3]))) continue;
        placed.push(box);
        n.node.style.display = "";
        peakShown++;
      }
      if (this.gParks) this.parkNodes.forEach(n => { n.dot.style.display = w < 0.7 ? "" : "none"; });
      if (this.gMines) this.mineNodes.forEach(n => { n.dot.style.display = w < 0.45 ? "" : "none"; });
    }

    select(iso3) {
      if (this.selected && this.paths[this.selected]) this.paths[this.selected].classList.remove("sel");
      this.selected = iso3;
      if (iso3 && this.paths[iso3]) this.paths[iso3].classList.add("sel");
    }

    bind() {
      const svg = this.svg;
      let drag = null, moved = 0;
      const toSvg = e => {
        const pt = svg.createSVGPoint();
        pt.x = e.clientX; pt.y = e.clientY;
        return pt.matrixTransform(svg.getScreenCTM().inverse());
      };
      svg.addEventListener("wheel", e => {
        e.preventDefault();
        const p = toSvg(e);
        const k = Math.exp(e.deltaY * 0.0014);
        const nw = Math.max(0.02, Math.min(2 * XB * 1.05, this.vb.w * k));
        const f = nw / this.vb.w;
        const v = { x: p.x - (p.x - this.vb.x) * f, y: p.y - (p.y - this.vb.y) * f, w: nw, h: this.vb.h * f };
        this.clampView(v); this.setView(v);
      }, { passive: false });

      svg.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY, vb: { ...this.vb } };
        moved = 0;
        svg.classList.add("dragging");
        try { svg.setPointerCapture(e.pointerId); } catch (err) { }
      });
      svg.addEventListener("pointermove", e => {
        if (drag) {
          const r = svg.getBoundingClientRect();
          const dx = (e.clientX - drag.x) / r.width * drag.vb.w;
          const dy = (e.clientY - drag.y) / r.height * drag.vb.h;
          moved = Math.max(moved, Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y));
          const v = { x: drag.vb.x - dx, y: drag.vb.y - dy, w: drag.vb.w, h: drag.vb.h };
          this.clampView(v); this.setView(v);
        } else if (this.onHover) {
          const t = e.target.closest && e.target.closest("[data-iso3]");
          this.onHover(t && t.dataset.iso3 ? { iso3: t.dataset.iso3, x: e.clientX, y: e.clientY } : null);
        }
      });
      const end = () => {
        if (!drag) return;
        svg.classList.remove("dragging");
        drag = null;
      };
      svg.addEventListener("pointerup", end);
      svg.addEventListener("pointercancel", end);
      svg.addEventListener("pointerleave", () => { if (this.onHover) this.onHover(null); });
      svg.addEventListener("click", e => {
        if (moved > 5) return;
        const t = e.target.closest && e.target.closest("[data-iso3]");
        const iso3 = t && t.dataset.iso3;
        if (this.onSelect) this.onSelect(iso3 || null, e);
      });

      let pinch = null;
      svg.addEventListener("touchstart", e => {
        if (e.touches.length === 2) {
          const [a, b] = e.touches;
          pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), w: this.vb.w, cx: (a.clientX + b.clientX) / 2, cy: (a.clientY + b.clientY) / 2 };
        }
      }, { passive: true });
      svg.addEventListener("touchmove", e => {
        if (pinch && e.touches.length === 2) {
          e.preventDefault();
          const [a, b] = e.touches;
          const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          const k = pinch.d / d;
          const nw = Math.max(0.02, Math.min(2 * XB, pinch.w * k));
          const r = svg.getBoundingClientRect();
          const px = (pinch.cx - r.left) / r.width, py = (pinch.cy - r.top) / r.height;
          const mx = this.vb.x + px * this.vb.w, my = this.vb.y + py * this.vb.h;
          const f = nw / this.vb.w;
          const v = { x: mx - (mx - this.vb.x) * f, y: my - (my - this.vb.y) * f, w: nw, h: this.vb.h * f };
          this.clampView(v); this.setView(v);
        }
      }, { passive: false });
      svg.addEventListener("touchend", () => { pinch = null; });
    }
  }

  /* ---------- small locator map for a country page ---------- */
  function renderLocator(container, iso3, opts = {}) {
    const tb = MD.topoBounds[iso3];
    const g = GEO_BY3[iso3];
    if (!tb || !g) {
      container.innerHTML = '<div class="empty" style="padding:30px">No map is available for this territory.</div>';
      return null;
    }
    const [x0, y0, x1, y1] = [tb[0], -tb[3], tb[2], -tb[1]];
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
    svg.setAttribute("class", "overlay");
    container.appendChild(svg);

    const gRat = group(svg, "graticule");
    for (let lon = -180; lon <= 180; lon += 10) {
      const pts = [];
      for (let lat = -85; lat <= 85; lat += 4) {
        const p = project(lon, lat);
        if (p[1] < y0 - 1 || p[1] > y1 + 1) continue;
        pts.push(p);
      }
      if (pts.length > 1) el("path", { d: pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(3) + " " + p[1].toFixed(3)).join(""), class: "grat", opacity: .45 }, gRat);
    }

    const gLakes = group(svg, "lakes");
    (MD.lakes.features || []).forEach(f => {
      const d = geomPath(f.geometry);
      if (d) el("path", { d, class: "mlake", "fill-opacity": .9 }, gLakes);
    });
    const gC = group(svg, "countries");
    const padx = (x1 - x0) * 0.35, pady = (y1 - y0) * 0.35;
    GEO.forEach(gg => {
      const b = gg.bbox;
      if (b[2] < x0 - padx || b[0] > x1 + padx || b[3] < y0 - pady || b[1] > y1 + pady) return;
      const p = el("path", { d: gg.d, class: "mcountry" }, gC);
      p.style.fill = gg.iso3 === iso3 ? "rgba(190,78,43,.18)" : "none";
      p.style.stroke = gg.iso3 === iso3 ? "#8E3416" : "rgba(26,22,17,.5)";
      p.style.strokeWidth = gg.iso3 === iso3 ? "1.4" : ".6";
      p.style.vectorEffect = "non-scaling-stroke";
      p.style.fillOpacity = "1";
    });
    const gR = group(svg, "rivers");
    (MD.rivers.features || []).forEach(f => {
      const d = geomPath(f.geometry);
      if (d) el("path", { d, class: "mriver", "stroke-width": .9, "vector-effect": "non-scaling-stroke" }, gR);
    });
    const f = FEATS[iso3] || {};
    const cw = x1 - x0;
    const placed = [];
    const fits = (x, y, w, h) => {
      const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (placed.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) return false;
      placed.push(box);
      return true;
    };
    const placeLabel = (parent, x, y, size, text, anchor) => {
      const w = text.length * size * 0.58, h = size * 1.05;
      if (!fits(x, y, w, h)) return false;
      const t = el("text", { x, y, class: "mcity-label", "font-size": size, "text-anchor": anchor || "start" }, parent);
      t.textContent = text;
      return true;
    };

    const gP = group(svg, "parks");
    (f.parks || []).forEach(pk => {
      const p = project(pk.lon, pk.lat);
      if (!okPt(p)) return;
      const dot = el("circle", { cx: p[0], cy: p[1], r: cw * 0.006, class: "mpark" }, gP);
      tooltip(dot, `${pk.name}${pk.year ? " · est. " + pk.year : ""}`);
    });
    const gCity = group(svg, "cities");
    (f.cities || []).slice(0, 8).forEach(c => {
      const p = project(c.lon, c.lat);
      if (!okPt(p)) return;
      const dot = el("circle", { cx: p[0], cy: p[1], r: cw * 0.005, class: "mcity" + (c.capital ? " cap" : "") }, gCity);
      tooltip(dot, `${c.name}${c.pop ? " · " + compact(c.pop) : ""}${c.capital ? " · capital" : ""}`);
      placeLabel(gCity, p[0] + cw * 0.008, p[1] + cw * 0.005, cw * 0.019, c.name);
    });
    const gMines = group(svg, "mines");
    (f.mines || []).slice(0, 40).forEach(m => {
      const p = project(m.lon, m.lat);
      if (!okPt(p)) return;
      const dot = el("circle", { cx: p[0], cy: p[1], r: cw * 0.0045, class: "mmine" }, gMines);
      tooltip(dot, `${m.name}${m.material ? " — " + m.material : ""}`);
    });
    const gPk = group(svg, "peaks");
    (f.peaks || []).slice(0, 4).forEach((pk, i) => {
      const p = project(pk.lon, pk.lat);
      if (!okPt(p)) return;
      const dot = el("circle", { cx: p[0], cy: p[1], r: cw * 0.004, fill: "#5b4636", stroke: "#fff", "stroke-width": cw * 0.0025 }, gPk);
      tooltip(dot, `${pk.name}${pk.m ? " — " + pk.m + " m" : ""}`);
      if (i < 2) placeLabel(gPk, p[0] + cw * 0.01, p[1] - cw * 0.006, cw * 0.019, pk.m ? `${pk.name} · ${pk.m} m` : pk.name);
    });
    return { svg, gR, gLakes, gP, gCity, gPk, gC, gMines };
  }

  window.MeridianMap = { project, XB, YB, AtlasMap, renderLocator, METRICS, GEO, GEO_BY3, rampColor, domain, compact, fmt, CONTINENT_COLORS };
})();
