/* Meridian — atlas application */
(function () {
  const A = window.ATLAS || {};
  const M = window.MeridianMap;
  const COUNTRY = A.countries || [];
  const FEAT = A.features || {};
  const BIOME = (A.biomes && A.biomes.countries) || {};
  const META = A.meta || {};
  const MD = A.mapdata || {};

  const BY3 = {}, BY2 = {};
  COUNTRY.forEach(c => { BY3[c.iso3] = c; BY2[c.iso2] = c; });
  const CONT = META.continents || {};
  const CONT_ORDER = ["Africa", "Asia", "Europe", "North America", "South America", "Oceania", "Antarctica"];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const strip = s => String(s == null ? "" : s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const T = s => esc(strip(s));
  const ic = (n, cls = "") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;

  const fmt = (n, d = 0) => (n == null || n === "" || isNaN(n)) ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d });
  function compact(n) {
    if (n == null || isNaN(n)) return "—";
    const a = Math.abs(n);
    if (a >= 1e12) return (n / 1e12).toFixed(2).replace(/\.?0+$/, "") + "T";
    if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
    if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(Math.round(n));
  }
  const pct = (n, d = 1) => (n == null || isNaN(n)) ? "—" : fmt(n, d) + "%";
  const money = n => (n == null || isNaN(n)) ? "—" : "$" + compact(n);
  const area = n => (n == null || isNaN(n)) ? "—" : fmt(n) + " km²";
  const flag = iso2 => `assets/flags/${String(iso2 || "").toLowerCase()}.png`;
  const curList = c => Array.isArray(c.currencies) ? c.currencies : Object.entries(c.currencies || {}).map(([k, v]) => Object.assign({ code: k }, v));
  const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(/[^\d.\-]/g, "")); return isNaN(n) ? null : n; };

  const LS = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem("meridian." + k)); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("meridian." + k, JSON.stringify(v)); } catch (e) { } }
  };
  let explored = new Set(LS.get("explored", []));
  let recent = LS.get("recent", []);
  const saveExplored = () => LS.set("explored", [...explored]);
  const addRecent = iso3 => { recent = [iso3, ...recent.filter(x => x !== iso3)].slice(0, 12); LS.set("recent", recent); };

  let toastTimer;
  function toast(msg) {
    const t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2400);
  }

  function fb(c, section, key) {
    const s = c && c.facts && c.facts[section];
    if (!s) return null;
    return key ? (s[key] || null) : s;
  }
  function findKey(obj, re, depth = 0) {
    if (!obj || typeof obj !== "object" || depth > 4) return null;
    for (const k in obj) {
      if (re.test(k) && typeof obj[k] === "string") return obj[k];
      const r = findKey(obj[k], re, depth + 1);
      if (r) return r;
    }
    return null;
  }
  const vv = x => (x == null || x === "" ? "—" : T(x));

  function tile(k, val, sub) {
    return `<div class="tile"><div class="t-k">${esc(k)}</div><div class="t-v">${val}</div>${sub ? `<div class="t-s">${sub}</div>` : ""}</div>`;
  }
  function card(title, icon, body, note) {
    return `<section class="card"><div class="card-h"><h3>${ic(icon)}${esc(title)}</h3>${note ? `<span class="ch-note">${esc(note)}</span>` : ""}</div><div class="card-b">${body}</div></section>`;
  }
  function kv(rows) {
    return `<div class="kv">${rows.filter(r => r && r[1] != null && r[1] !== "").map(([k, val]) =>
      `<div class="r"><div class="k">${esc(k)}</div><div class="v">${val}</div></div>`).join("")}</div>`;
  }
  function bars(items, color) {
    const max = Math.max(...items.map(i => i.value || 0), 1);
    return `<div class="barlist">${items.map(i => `<div class="bar-row"><div class="bl">${esc(i.label)}</div>
      <div class="bt"><div class="bf" style="width:${Math.max(2, (i.value || 0) / max * 100)}%;background:${i.color || color || "var(--terra)"}"></div></div>
      <div class="bv">${i.text || fmt(i.value)}</div></div>`).join("")}</div>`;
  }
  function donut(parts, center) {
    const total = parts.reduce((s, p) => s + (p.value || 0), 0) || 1;
    const R = 54, C = 2 * Math.PI * R;
    let off = 0;
    const segs = parts.map(p => {
      const len = (p.value || 0) / total * C;
      const s = `<circle cx="66" cy="66" r="${R}" stroke="${p.color}" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"/>`;
      off += len; return s;
    }).join("");
    return `<div class="donutwrap"><svg class="donut" viewBox="0 0 132 132">${segs}</svg>
      <div class="donut-legend">${parts.map(p => `<div><i style="background:${p.color}"></i>${esc(p.label)}<span>${p.text || pct(p.value)}</span></div>`).join("")}</div></div>`;
  }

  /* ---------- search index ---------- */
  const SEARCH = [];
  COUNTRY.forEach(c => SEARCH.push({ t: "country", iso3: c.iso3, iso2: c.iso2, name: c.name, sub: `${c.capital ? c.capital.name : ""} · ${c.continent || ""}`, flag: true }));
  Object.entries(FEAT).forEach(([iso3, f]) => {
    const c = BY3[iso3]; if (!c) return;
    (f.parks || []).slice(0, 8).forEach(p => SEARCH.push({ t: "park", iso3, name: p.name, sub: `National park · ${c.name}`, icon: "tree" }));
    (f.regions || []).slice(0, 6).forEach(p => SEARCH.push({ t: "landform", iso3, name: p.name, sub: `${p.type} · ${c.name}`, icon: "mountain" }));
    (f.rivers || []).slice(0, 5).forEach(p => SEARCH.push({ t: "river", iso3, name: p.name, sub: `River · ${c.name}`, icon: "waves" }));
  });
  function searchAll(q) {
    q = q.trim().toLowerCase();
    if (!q) return { countries: COUNTRY.slice().sort((a, b) => a.name.localeCompare(b.name)).slice(0, 7).map(c => ({ t: "country", iso3: c.iso3, iso2: c.iso2, name: c.name, sub: `${c.capital ? c.capital.name : ""} · ${c.continent || ""}`, flag: true })), other: [] };
    const score = s => s.name.toLowerCase() === q ? 0 : s.name.toLowerCase().startsWith(q) ? 1 : s.name.toLowerCase().includes(q) ? 2 : s.sub.toLowerCase().includes(q) ? 3 : 99;
    const hits = SEARCH.map(s => ({ s, k: score(s) })).filter(x => x.k < 99).sort((a, b) => a.k - b.k || a.s.name.length - b.s.name.length).slice(0, 24).map(x => x.s);
    return { countries: hits.filter(h => h.t === "country"), other: hits.filter(h => h.t !== "country") };
  }

  /* ---------- router ---------- */
  const routes = {};
  let currentView = null;
  function parse() {
    const h = (location.hash || "#/").replace(/^#\/?/, "");
    const [path, qs] = h.split("?");
    return { seg: path.split("/").filter(Boolean), params: new URLSearchParams(qs || "") };
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  // Re-focusing the live map avoids a full SVG rebuild (and its white flash).
  function refocusLiveMap() {
    if (!mapInst || currentView !== "maps") return false;
    const f = (new URLSearchParams((location.hash.split("?")[1] || "")).get("focus") || "").toUpperCase();
    if (!f || !BY3[f]) return false;
    const chip = $("#mhFocus");
    if (chip) {
      chip.hidden = false;
      chip.href = `#/c/${f}`;
      chip.innerHTML = `${ic("back")}<span>${esc(BY3[f].name)} profile</span>`;
    }
    if (!mapInst.flyToISO(f)) mapInst.fit();
    mapInst.select(f);
    return true;
  }

  function render() {
    if (refocusLiveMap()) return;
    const { seg, params } = parse();
    const name = seg[0] || "home";
    const fn = routes[name] || routes.home;
    $("#view").innerHTML = fn(seg.slice(1), params) || "";
    currentView = name;
    if (name !== "maps") mapInst = null;
    $$(".nav a").forEach(a => a.classList.toggle("on", a.dataset.nav === name || ((name === "country" || name === "c") && a.dataset.nav === "atlas")));
    window.scrollTo(0, 0);
    if (routes[`${name}:mount`]) routes[`${name}:mount`](seg.slice(1), params);
  }
  window.appBack = function () {
    const { seg } = parse();
    if (seg.length) { go("#/atlas"); return true; }
    if ($("#searchOverlay") && !$("#searchOverlay").hidden) { closeSearch(); return true; }
    return false;
  };

  /* ---------- home ---------- */
  const SOVEREIGN = COUNTRY.filter(c => c.unMember && c.stats.population > 400000);
  function countryOfDay() {
    const d = new Date();
    const seed = d.getUTCFullYear() * 1000 + Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000);
    return SOVEREIGN[seed % SOVEREIGN.length];
  }
  function surprise() { return SOVEREIGN[Math.floor(Math.random() * SOVEREIGN.length)]; }

  routes.home = () => {
    const cod = countryOfDay();
    const totalPop = COUNTRY.reduce((s, c) => s + (c.stats.population || 0), 0);
    const totalArea = COUNTRY.reduce((s, c) => s + (c.stats.areaKm2 || 0), 0);
    const langs = new Set(); COUNTRY.forEach(c => (Array.isArray(c.languages) ? c.languages : Object.values(c.languages || {})).forEach(l => langs.add(l)));
    const counts = {}; COUNTRY.forEach(c => { counts[c.continent] = (counts[c.continent] || 0) + 1; });
    const riverCount = (MD.rivers.features || []).length;
    const lakeCount = (MD.lakes.features || []).length;
    const parkCount = Object.values(FEAT).reduce((s, f) => s + (f.parksTotal || 0), 0);
    const labelCount = (MD.labels || []).length;
    const biomeCount = Object.keys((A.biomes && A.biomes.legend) || {}).length;

    const records = [
      { k: "Largest country", c: COUNTRY.slice().sort((a, b) => (b.stats.areaKm2 || 0) - (a.stats.areaKm2 || 0))[0], val: c => area(c.stats.areaKm2) },
      { k: "Most populous", c: COUNTRY.slice().sort((a, b) => (b.stats.population || 0) - (a.stats.population || 0))[0], val: c => compact(c.stats.population) + " people" },
      { k: "Highest point", c: COUNTRY.slice().sort((a, b) => ((b.stats.highest || {}).m || 0) - ((a.stats.highest || {}).m || 0))[0], val: c => `${c.stats.highest.name} · ${fmt(c.stats.highest.m)} m` },
      { k: "Longest life expectancy", c: COUNTRY.slice().sort((a, b) => (b.stats.lifeExp || 0) - (a.stats.lifeExp || 0))[0], val: c => fmt(c.stats.lifeExp, 1) + " years" },
      { k: "Most forested", c: COUNTRY.slice().sort((a, b) => (b.stats.forestPct || 0) - (a.stats.forestPct || 0))[0], val: c => pct(c.stats.forestPct) + " forest" },
      { k: "Most parks mapped", c: COUNTRY.slice().sort((a, b) => ((FEAT[b.iso3] || {}).parksTotal || 0) - ((FEAT[a.iso3] || {}).parksTotal || 0))[0], val: c => fmt((FEAT[c.iso3] || {}).parksTotal || 0) + " parks" }
    ];

    return `
    <section class="hero"><div class="wrap">
      <div class="hero-grid">
        <div class="hero-copy">
          <div class="kicker">A field atlas · ${COUNTRY.length} countries · offline</div>
          <h1 class="hero-title">The whole world,<span class="l2">country by country.</span><span class="l3">Landscapes, rivers, mountains, deserts, biomes, minerals, roads, cities, parks, anthems and leaders.</span></h1>
          <p class="lede">Meridian is a pocket atlas with an opinion: geography is best understood one country at a time. Every profile is layered — physical, human, economic and political — with maps you can read at a glance.</p>
          <div class="hero-actions">
            <a class="btn primary" href="#/atlas">${ic("atlas")} Open the atlas</a>
            <a class="btn ghost" href="#/maps">${ic("map")} Explore the map</a>
            <a class="btn ghost" href="#/c/${surprise().iso3}">${ic("shuffle")} Surprise me</a>
          </div>
          <div class="hero-stats">
            <div class="hstat"><b>${COUNTRY.length}</b><span>Countries &amp; territories</span></div>
            <div class="hstat"><b>${compact(totalPop)}</b><span>People</span></div>
            <div class="hstat"><b>${compact(totalArea)} km²</b><span>Land area</span></div>
            <div class="hstat"><b>${langs.size}</b><span>Languages</span></div>
          </div>
        </div>
        <aside class="hero-card">
          <div class="hc-map"><img src="assets/maps/topo/${cod.iso3}.jpg" alt="Relief map of ${esc(cod.name)}" loading="lazy"></div>
          <div class="hc-body">
            <img class="hc-flag" src="${flag(cod.iso2)}" alt="">
            <div><h3>${esc(cod.name)}</h3><div class="hc-sub">${esc(cod.capital ? cod.capital.name : "")} · ${esc(cod.continent || "")}</div></div>
          </div>
          <div class="hc-stats">
            <div><b>${compact(cod.stats.population)}</b><span>People</span></div>
            <div><b>${compact(cod.stats.areaKm2)}</b><span>km²</span></div>
            <div><b>${cod.stats.lifeExp ? fmt(cod.stats.lifeExp, 0) : "—"}</b><span>Life yrs</span></div>
          </div>
          <a class="hc-link" href="#/c/${cod.iso3}">Open profile ${ic("arrow")}</a>
        </aside>
      </div>
    </div></section>

    <section class="section" style="padding-top:8px"><div class="wrap">
      <div class="sec-head"><div><div class="kicker">Seven continents</div><h2>Choose a latitude, then a country.</h2></div>
      <a class="sec-link" href="#/atlas">All countries ${ic("arrow")}</a></div>
      <div class="cont-grid">
        ${CONT_ORDER.map(k => {
          const c = CONT[k] || { color: "#8a7a63" };
          return `<a class="cont-card" style="--cc:${c.color}" href="#/atlas?c=${encodeURIComponent(k)}">
            <div class="cc-bar"></div><div class="cc-n">${counts[k] || 0}</div>
            <div class="cc-name">${esc(k)}</div><div class="cc-sub">${esc((c.blurb || "").split(".")[0])}</div></a>`;
        }).join("")}
      </div>
    </div></section>`;

    return `
    <section class="section" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><div><div class="kicker">What is inside</div><h2>Every layer of a country.</h2>
      <p>Six collections, drawn from public-domain atlases and open data, all stored on your device.</p></div></div>
      <div class="cat-grid">
        <a class="cat-card" href="#/maps?layer=terrain"><div class="cat-ico" style="--catbg:rgba(94,140,168,.14);--catfg:#3E7392">${ic("waves")}</div>
          <div><h3>Land &amp; water</h3><p>Rivers, lakes, watersheds, aquifers and coastlines — ${riverCount + lakeCount} mapped features.</p></div><span class="cat-n">01</span></a>
        <a class="cat-card" href="#/maps?layer=terrain"><div class="cat-ico" style="--catbg:rgba(190,78,43,.12)">${ic("mountain")}</div>
          <div><h3>Mountains &amp; deserts</h3><p>Ranges, plateaus, plains, valleys and deserts — ${labelCount} named landforms.</p></div><span class="cat-n">02</span></a>
        <a class="cat-card" href="#/maps?layer=biomes"><div class="cat-ico" style="--catbg:rgba(60,106,68,.12);--catfg:#3C6A44">${ic("leaf")}</div>
          <div><h3>Biomes &amp; grasslands</h3><p>${biomeCount} biome types from tundra to savanna, measured country by country.</p></div><span class="cat-n">03</span></a>
        <a class="cat-card" href="#/c/${cod.iso3}?tab=minerals"><div class="cat-ico" style="--catbg:rgba(185,135,38,.14);--catfg:#9A6B1E">${ic("gem")}</div>
          <div><h3>Minerals &amp; mining</h3><p>What is dug, drilled and exported — and the districts where it is found.</p></div><span class="cat-n">04</span></a>
        <a class="cat-card" href="#/maps?layer=political"><div class="cat-ico" style="--catbg:rgba(110,58,90,.12);--catfg:#6E3A5A">${ic("train")}</div>
          <div><h3>Transport &amp; cities</h3><p>Railways, roads, ports, airports and the cities that anchor them.</p></div><span class="cat-n">05</span></a>
        <a class="cat-card" href="#/atlas?sort=parks"><div class="cat-ico" style="--catbg:rgba(32,90,85,.12);--catfg:#205A55">${ic("tree")}</div>
          <div><h3>Parks &amp; anthems</h3><p>${fmt(parkCount)} national parks, plus the anthem, flag and leaders of each state.</p></div><span class="cat-n">06</span></a>
      </div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><div><div class="kicker">Records</div><h2>Extremes worth knowing.</h2></div><a class="sec-link" href="#/compare">Compare two ${ic("arrow")}</a></div>
      <div class="cat-grid">
        ${records.map(r => `<a class="cat-card" href="#/c/${r.c.iso3}">
          <img src="${flag(r.c.iso2)}" alt="" style="width:46px;border-radius:4px;border:1px solid var(--line);flex:none">
          <div><h3>${esc(r.c.name)}</h3><p>${esc(r.val(r.c))}</p></div>
          <span class="cat-n">${esc(r.k.split(" ")[0].toUpperCase())}</span></a>`).join("")}
      </div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="wrap">
      <div class="card" style="display:grid;grid-template-columns:1.1fr .9fr;overflow:hidden">
        <div style="padding:clamp(20px,4vw,42px)">
          <div class="kicker">The method</div>
          <h2 class="display" style="font-size:clamp(26px,3.4vw,40px);margin-top:10px">Read a country like a map, not a list.</h2>
          <p class="prose" style="margin-top:12px">Start with the shape of the land. Add water. See what grows where. Then follow the minerals, roads and cities that people built on top. Meridian keeps those layers together, so a fact about copper in Chile sits next to the Andes and the Atacama.</p>
          <div class="row gap10" style="margin-top:18px;flex-wrap:wrap">
            <a class="btn sm primary" href="#/quiz">${ic("spark")} Test yourself</a>
            <a class="btn sm ghost" href="#/field">${ic("bookmark")} Keep field notes</a>
          </div>
        </div>
        <div style="background:linear-gradient(150deg,#E9DFC7,#F6F0E0);display:grid;place-items:center;padding:18px">
          <img src="assets/maps/topo/${cod.iso3}.jpg" alt="" style="border-radius:10px;border:1px solid var(--line-2);box-shadow:0 18px 40px -22px rgba(0,0,0,.5);transform:rotate(-1deg);max-height:260px;object-fit:cover">
        </div>
      </div>
    </div></section>`;
  };

  /* ---------- atlas list ---------- */
  const atlasState = { q: "", cont: "All", sort: "name", view: LS.get("view", "grid") };

  function countryCard(c) {
    const done = explored.has(c.iso3);
    const parks = (FEAT[c.iso3] || {}).parksTotal || 0;
    return `<a class="ccard" href="#/c/${c.iso3}" data-iso3="${c.iso3}">
      <div class="ccard-flag">
        <img src="${flag(c.iso2)}" alt="Flag of ${esc(c.name)}" loading="lazy">
        <span class="ccard-cont">${esc(c.continent || "")}</span>
        ${done ? `<span class="ccard-done">${ic("check")}</span>` : ""}
      </div>
      <div class="ccard-body">
        <h3>${esc(c.name)}</h3>
        <div class="ccard-native">${esc(c.official || c.native || "")}</div>
        <div class="ccard-meta">
          <span>${ic("pin")}${esc(c.capital ? c.capital.name : "—")}</span>
          <span>${ic("users")}${compact(c.stats.population)}</span>
          <span>${ic("ruler")}${compact(c.stats.areaKm2)} km²</span>
        </div>
      </div>
    </a>`;
  }

  function atlasFiltered() {
    let list = COUNTRY.slice();
    if (atlasState.cont !== "All") list = list.filter(c => c.continent === atlasState.cont);
    const q = atlasState.q.trim().toLowerCase();
    if (q) list = list.filter(c => c.name.toLowerCase().includes(q) || (c.capital && c.capital.name.toLowerCase().includes(q)) || (c.official || "").toLowerCase().includes(q) || (c.iso3 || "").toLowerCase() === q);
    const s = atlasState.sort;
    const by = {
      name: (a, b) => a.name.localeCompare(b.name),
      population: (a, b) => (b.stats.population || 0) - (a.stats.population || 0),
      area: (a, b) => (b.stats.areaKm2 || 0) - (a.stats.areaKm2 || 0),
      density: (a, b) => (b.stats.density || 0) - (a.stats.density || 0),
      life: (a, b) => (b.stats.lifeExp || 0) - (a.stats.lifeExp || 0),
      parks: (a, b) => ((FEAT[b.iso3] || {}).parksTotal || 0) - ((FEAT[a.iso3] || {}).parksTotal || 0),
      explored: (a, b) => (explored.has(b.iso3) ? 1 : 0) - (explored.has(a.iso3) ? 1 : 0) || a.name.localeCompare(b.name)
    }[s] || by.name;
    return list.sort(by);
  }

  function renderAtlasGrid() {
    const list = atlasFiltered();
    const grid = $("#atlasGrid"); if (!grid) return;
    grid.className = "country-grid" + (atlasState.view === "list" ? " list" : "");
    grid.innerHTML = list.length ? list.map(countryCard).join("") : `<div class="empty">No country matches “${esc(atlasState.q)}”. Try another spelling.</div>`;
    const rc = $("#atlasCount"); if (rc) rc.textContent = `${list.length} ${list.length === 1 ? "country" : "countries"}`;
  }

  routes.atlas = (seg, params) => {
    atlasState.cont = params.get("c") || "All";
    atlasState.sort = params.get("sort") || "name";
    const conts = ["All", ...CONT_ORDER.filter(k => COUNTRY.some(c => c.continent === k))];
    return `<div class="wrap">
      <header class="atlas-head">
        <div class="kicker">The atlas</div>
        <h1>Every country,<br>one shelf.</h1>
        <p class="lede" style="margin-top:10px">Search by name or capital. Filter by continent. Sort by size, people or parks. Tap any card to open the full dossier.</p>
      </header>
      <div class="toolbar">
        <div class="search-inline">${ic("search")}<input id="atlasQ" type="search" placeholder="Search 250 countries…" value="${esc(atlasState.q)}" autocomplete="off"></div>
        <div class="chipbar" id="atlasChips">
          ${conts.map(k => `<button data-cont="${esc(k)}" class="${k === atlasState.cont ? "on" : ""}">${esc(k)}</button>`).join("")}
        </div>
        <div class="tool-right">
          <select class="select" id="atlasSort">
            <option value="name">A → Z</option>
            <option value="population">Most people</option>
            <option value="area">Largest area</option>
            <option value="density">Most dense</option>
            <option value="life">Longest lives</option>
            <option value="parks">Most parks</option>
            <option value="explored">Explored first</option>
          </select>
          <div class="viewtoggle">
            <button data-view="grid" class="${atlasState.view === "grid" ? "on" : ""}" aria-label="Grid view">${ic("grid")}</button>
            <button data-view="list" class="${atlasState.view === "list" ? "on" : ""}" aria-label="List view">${ic("list")}</button>
          </div>
        </div>
      </div>
      <div class="result-count" id="atlasCount"></div>
      <div id="atlasGrid"></div>
    </div>`;
  };

  routes["atlas:mount"] = () => {
    const sel = $("#atlasSort"); if (sel) sel.value = atlasState.sort;
    const q = $("#atlasQ");
    if (q) q.addEventListener("input", () => { atlasState.q = q.value; renderAtlasGrid(); });
    $$("#atlasChips button").forEach(b => b.addEventListener("click", () => {
      atlasState.cont = b.dataset.cont;
      $$("#atlasChips button").forEach(x => x.classList.toggle("on", x === b));
      renderAtlasGrid();
    }));
    if (sel) sel.addEventListener("change", () => { atlasState.sort = sel.value; renderAtlasGrid(); });
    $$(".viewtoggle button").forEach(b => b.addEventListener("click", () => {
      atlasState.view = b.dataset.view; LS.set("view", atlasState.view);
      $$(".viewtoggle button").forEach(x => x.classList.toggle("on", x === b));
      renderAtlasGrid();
    }));
    renderAtlasGrid();
    if (q && atlasState.q) q.focus();
  };

  /* ---------- country page ---------- */
  const TABS = [
    ["overview", "Overview", "atlas"], ["physical", "Land & water", "mountain"], ["biomes", "Biomes", "leaf"],
    ["minerals", "Minerals", "gem"], ["transport", "Transport", "train"], ["cities", "Cities", "city"],
    ["parks", "Parks", "tree"], ["people", "People", "users"], ["government", "Government", "landmark"],
    ["economy", "Economy", "coin"], ["dossier", "Full dossier", "bookmark"]
  ];

  function countryTabs(c, active) {
    return `<div class="tabs"><div class="wrap"><div class="tabs-inner">
      ${TABS.map(([k, label, icon]) => `<button data-tab="${k}" class="${k === active ? "on" : ""}">${ic(icon)}${esc(label)}</button>`).join("")}
    </div></div></div>`;
  }

  routes.country = (seg, params) => {
    const iso3 = (seg[0] || "").toUpperCase();
    const c = BY3[iso3];
    if (!c) return `<div class="wrap page"><div class="empty">Country not found. <a href="#/atlas" style="color:var(--terra)">Back to the atlas</a>.</div></div>`;
    addRecent(c.iso3);
    const tab = TABS.some(t => t[0] === params.get("tab")) ? params.get("tab") : "overview";
    const s = c.stats || {};
    const done = explored.has(c.iso3);
    const hi = s.highest || {}, lo = s.lowest || {};
    const contColor = (CONT[c.continent] || {}).color || "var(--terra)";
    return `<div class="wrap">
      <nav class="crumbs"><a href="#/atlas">Atlas</a>${ic("chevron")}<a href="#/atlas?c=${encodeURIComponent(c.continent || "")}">${esc(c.continent || "")}</a>${ic("chevron")}<span>${esc(c.name)}</span></nav>
      <header class="chero">
        <div class="chero-flag${/^(NP|CH|VA)$/i.test(c.iso2) ? " free" : ""}"><div class="cf-tape"></div><img src="${flag(c.iso2)}" alt="Flag of ${esc(c.name)}"></div>
        <div class="chero-main">
          <div class="chip-row">
            <span class="chip dot" style="color:${contColor};border-color:${contColor}55">${esc(c.continent || "")}</span>
            ${c.subregion && c.subregion !== c.continent ? `<span class="chip">${esc(c.subregion)}</span>` : ""}
            ${c.unMember ? `<span class="chip">UN member</span>` : ""}
            ${c.landlocked ? `<span class="chip">Landlocked</span>` : ""}
            <span class="chip">${esc(c.iso3)}</span>
          </div>
          <h1>${esc(c.name)}</h1>
          <div class="chero-native">${esc(c.official || c.native || "")}${c.native && c.native !== c.name ? ` · ${esc(c.native)}` : ""}</div>
          <div class="chero-actions">
            <button class="btn ${done ? "terra" : "primary"}" data-action="explore">${ic(done ? "check" : "bookmark")} ${done ? "Explored" : "Mark explored"}</button>
            <a class="btn ghost" href="#/compare?a=${c.iso3}">${ic("scale")} Compare</a>
            <a class="btn ghost" href="#/maps?focus=${c.iso3}">${ic("map")} Full map</a>
            <button class="btn ghost" data-action="share">${ic("download")} Share</button>
          </div>
        </div>
        <div class="chero-side">
          <div class="stamp">Plate<b>${esc(c.iso3)}</b>Meridian atlas</div>
          <div class="stamp" style="transform:rotate(-2deg)">${esc(c.flagEmoji || "")}<br>${esc(c.callingCode || "")}</div>
        </div>
      </header>
      <div class="statstrip">
        <div class="ss"><b>${compact(s.population)}</b><span>Population</span><small>${s.popYear ? s.popYear + " estimate" : ""}</small></div>
        <div class="ss"><b>${compact(s.areaKm2)}</b><span>Area km²</span><small>${s.landKm2 ? compact(s.landKm2) + " land" : ""}</small></div>
        <div class="ss"><b>${esc(c.capital ? c.capital.name : "—")}</b><span>Capital</span><small>${esc(c.capital && c.capital.timezone ? c.capital.timezone.split("(")[0] : "")}</small></div>
        <div class="ss"><b>${s.density ? fmt(s.density, 1) : "—"}</b><span>People / km²</span><small>${s.urbanPct ? pct(s.urbanPct, 0) + " urban" : ""}</small></div>
        <div class="ss"><b>${s.lifeExp ? fmt(s.lifeExp, 1) : "—"}</b><span>Life expectancy</span><small>years at birth</small></div>
        <div class="ss"><b>${hi.m != null ? fmt(hi.m) + " m" : "—"}</b><span>Highest point</span><small>${esc(hi.name || "")}</small></div>
      </div>
      ${countryTabs(c, tab)}
      <div class="cbody">
        <div class="cmain" id="cTab">${renderTab(c, tab)}</div>
        ${countrySide(c)}
      </div>
    </div>`;
  };

  function renderTab(c, tab) {
    switch (tab) {
      case "physical": return tabPhysical(c);
      case "biomes": return tabBiomes(c);
      case "minerals": return tabMinerals(c);
      case "transport": return tabTransport(c);
      case "cities": return tabCities(c);
      case "parks": return tabParks(c);
      case "people": return tabPeople(c);
      case "government": return tabGovernment(c);
      case "economy": return tabEconomy(c);
      case "dossier": return tabDossier(c);
      default: return tabOverview(c);
    }
  }

  function tabOverview(c) {
    const s = c.stats || {};
    const bg = fb(c, "Introduction", "Background") || fb(c, "Economy", "Economic overview");
    const note = findKey(c.facts, /geography\s*-\s*note/i) || findKey(c.facts, /^note$/i);
    const langs = Array.isArray(c.languages) && c.languages.length ? c.languages.join(", ") : (c.identity && c.identity.languagesText) || "";
    const curr = curList(c).map(x => `${x.name}${x.symbol ? ` (${x.symbol})` : ""}`).join(", ");
    const idRows = [
      ["Capital", c.capital ? `<strong>${esc(c.capital.name)}</strong>${c.capital.etymology ? `<div class="small" style="margin-top:3px">${esc(strip(c.capital.etymology))}</div>` : ""}` : null],
      ["Demonym", c.identity && c.identity.demonym ? esc(c.identity.demonym) : null],
      ["Languages", langs ? esc(strip(langs)) : null],
      ["Currency", curr ? esc(curr) : null],
      ["Calling code", c.callingCode ? `<span class="mono">${esc(c.callingCode)}</span>` : null],
      ["Internet TLD", (c.tld || []).length ? `<span class="mono">${esc(c.tld.join(", "))}</span>` : null],
      ["Drives on", c.drives ? esc(c.drives) : null],
      ["Time zone", (c.timezones || []).length ? esc(c.timezones.join(", ")) : (c.capital && c.capital.timezone ? esc(c.capital.timezone.split("(")[0]) : null)]
    ];
    const region = (FEAT[c.iso3] || {}).regions || [];
    const mountains = region.filter(r => /Mountain|Plateau|Valley|Basin/i.test(r.type)).slice(0, 6);
    const deserts = region.filter(r => /Desert/i.test(r.type)).slice(0, 4);
    return `
      ${card("Geography at a glance", "globe", `
        ${kv([
          ["Location", c.physical && c.physical.location ? T(c.physical.location) : null],
          ["Climate", c.physical && c.physical.climate ? T(c.physical.climate) : null],
          ["Terrain", c.physical && c.physical.terrain ? T(c.physical.terrain) : null],
          ["Coordinates", c.physical && c.physical.coords ? `<span class="mono">${esc(c.physical.coords)}</span>` : null]
        ])}
        ${note ? `<div class="quote" style="margin-top:14px">${T(note)}<cite>Geography note</cite></div>` : ""}`)}
      ${bg ? `<section class="card"><div class="card-h"><h3>${ic("atlas")}The short history</h3><span class="ch-note">Introduction</span></div>
        <div class="card-b"><div class="prose dropcap hist-body"><p>${T(bg)}</p></div>
        <button class="btn ghost hist-more" style="margin-top:12px">Read the full history</button></div></section>` : ""}
      ${card("Identity & practicalities", "flag", kv(idRows))}
      ${(mountains.length || deserts.length) ? card("Landform vocabulary", "mountain", `
        ${mountains.length ? `<div class="small" style="margin-bottom:5px">Mountains, plateaus &amp; basins</div><div class="taglist" style="margin-bottom:12px">${mountains.map(m => `<span class="tag"><i style="background:var(--ochre)"></i>${esc(m.name)}<span class="small">${esc(m.type)}</span></span>`).join("")}</div>` : ""}
        ${deserts.length ? `<div class="small" style="margin-bottom:5px">Deserts &amp; drylands</div><div class="taglist">${deserts.map(m => `<span class="tag"><i style="background:#C98B45"></i>${esc(m.name)}</span>`).join("")}</div>` : ""}`) : ""}
      ${quickNumbers(c)}`;
  }

  function quickNumbers(c) {
    const s = c.stats || {};
    const items = [
      ["Population", compact(s.population), s.popYear ? "est. " + s.popYear : ""],
      ["Density", s.density ? fmt(s.density, 1) : "—", "people / km²"],
      ["Urban", s.urbanPct != null ? pct(s.urbanPct, 0) : "—", "of population"],
      ["Forest", s.forestPct != null ? pct(s.forestPct, 0) : "—", "of land"],
      ["Arable", s.arablePct != null ? pct(s.arablePct, 0) : "—", "of land"],
      ["Coastline", s.coastlineKm != null ? fmt(s.coastlineKm) + " km" : "—", s.landlocked ? "landlocked" : "seaboard"],
      ["Life expectancy", s.lifeExp ? fmt(s.lifeExp, 1) : "—", "years"],
      ["Median age", s.medianAge ? fmt(s.medianAge, 1) : "—", "years"]
    ];
    return card("Numbers that frame the country", "chart", `<div class="tiles">${items.map(i => tile(i[0], i[1], i[2])).join("")}</div>`);
  }

  const REGION_LABEL = {
    "Range/mtn": "Mountain ranges", "Mountain range": "Mountain ranges", "Desert": "Deserts",
    "Plain": "Plains", "Basin": "Basins", "Valley": "Valleys & rifts", "Wetlands": "Wetlands & swamps",
    "Delta": "Deltas", "Island": "Islands", "Peninsula": "Peninsulas", "Plateau": "Plateaus",
    "Lowland": "Lowlands", "Upland": "Uplands", "Coast": "Coasts", "Isthmus": "Isthmuses",
    "Gorge": "Gorges", "Tundra": "Tundra", "Reef": "Reefs", "Foothills": "Foothills"
  };
  const REGION_COLOR = {
    "Desert": "#C98B45", "Wetlands": "#6E9BB8", "Wetland": "#6E9BB8", "Delta": "#6E9BB8",
    "Range/mtn": "#8C6A4F", "Mountain range": "#8C6A4F", "Plateau": "#A8762A", "Basin": "#A8762A",
    "Plain": "#A9B77A", "Valley": "#A8762A"
  };

  function tabPhysical(c) {
    const s = c.stats || {}, ph = c.physical || {}, f = FEAT[c.iso3] || {};
    const rivers = f.rivers || [], lakes = f.lakes || [], regions = f.regions || [];
    const peaks = (f.peaks || []).slice().sort((a, b) => (b.m || 0) - (a.m || 0));
    const groups = {};
    regions.forEach(r => { const k = REGION_LABEL[r.type] || r.type; (groups[k] = groups[k] || []).push(r); });
    const env = fb(c, "Environment", "Environmental issues");
    const landUse = ph.landUse || {};
    const forest = num(landUse.forest) || s.forestPct || 0;
    const arable = num(landUse["agricultural land: arable land"]) || s.arablePct || 0;
    const pasture = num(landUse["agricultural land: permanent pasture"]) || 0;
    const luParts = [
      { label: "Forest", value: forest, color: "#3C6A44" },
      { label: "Arable & crops", value: arable, color: "#C99A3B" },
      { label: "Pasture", value: pasture, color: "#A9B77A" },
      { label: "Other", value: Math.max(0, 100 - (forest + arable + pasture)), color: "#D8CDB6" }
    ];
    const mineralGroups = Object.entries(ph.minerals || {});
    return `
      ${card("Elevation", "mountain", `<div class="tiles">
        ${tile("Highest point", s.highest && s.highest.m != null ? fmt(s.highest.m) + " m" : "—", esc(s.highest ? s.highest.name : ""))}
        ${tile("Lowest point", s.lowest && s.lowest.m != null ? fmt(s.lowest.m) + " m" : "—", esc(s.lowest ? s.lowest.name : ""))}
        ${tile("Mean elevation", s.meanElevM != null ? fmt(s.meanElevM) + " m" : "—", "average over land")}
        ${tile("Coastline", s.coastlineKm != null ? fmt(s.coastlineKm) + " km" : "—", s.landlocked ? "landlocked" : "shoreline")}
      </div>
      <div style="display:flex;align-items:flex-end;gap:2px;height:76px;margin-top:16px;border-bottom:1px solid var(--line)">
        <div style="flex:1;height:${s.lowest && s.lowest.m < 0 ? 22 : 6}%;background:#8FB4C6;border-radius:3px 3px 0 0"></div>
        <div style="flex:1;height:${s.meanElevM ? Math.min(80, Math.max(8, s.meanElevM / 90)) : 12}%;background:#C9A26B;border-radius:3px 3px 0 0"></div>
        <div style="flex:1;height:${s.highest && s.highest.m ? Math.min(100, Math.max(12, s.highest.m / 90)) : 12}%;background:#8C6A4F;border-radius:3px 3px 0 0"></div>
      </div>
      <div class="row" style="justify-content:space-between;margin-top:6px"><span class="small">lowest</span><span class="small">mean</span><span class="small">highest</span></div>`)}
      ${(ph.terrain || ph.climate || ph.location) ? card("Terrain & climate", "globe", kv([
        ["Location", ph.location ? T(ph.location) : null],
        ["Climate", ph.climate ? T(ph.climate) : null],
        ["Terrain", ph.terrain ? T(ph.terrain) : null],
        ["Land use", `forest ${pct(forest, 1)} · arable ${pct(arable, 1)} · pasture ${pct(pasture, 1)}`]
      ])) : ""}
      ${peaks.length ? card("Mountains & peaks", "mountain", `
        <div class="taglist">${peaks.slice(0, 14).map(pk => `<span class="tag"><i style="background:#8C6A4F"></i>${esc(pk.name)}${pk.m != null ? `<span class="small">${fmt(pk.m)} m</span>` : ""}</span>`).join("")}</div>
        <div class="small" style="margin-top:10px">Natural Earth summits plus Wikidata peaks above 3,500 m and the national high point — the tallest ${Math.min(14, peaks.length)} of ${peaks.length} recorded here.</div>`, `${peaks.length} summits`) : ""}
      ${rivers.length ? card("Rivers", "waves", `
        <div class="taglist">${rivers.map(r => `<span class="tag"><i style="background:#5E8CA8"></i>${esc(r.name)}${r.rank != null && r.rank <= 3 ? `<span class="small">major</span>` : ""}</span>`).join("")}</div>
        ${ph.watersheds ? `<div style="margin-top:14px">${kv(Object.entries(ph.watersheds).map(([k, val]) => [k, T(val)]))}</div>` : ""}
        ${ph.aquifers ? `<div class="small" style="margin-top:10px">Aquifers: <strong>${esc(strip(ph.aquifers))}</strong></div>` : ""}`, `${rivers.length} mapped`) : ""}
      ${(lakes.length || ph.lakes) ? card("Lakes & reservoirs", "waves", `
        ${ph.lakes ? `<p class="prose">${T(ph.lakes)}</p>` : ""}
        ${lakes.length ? `<div class="taglist" style="margin-top:10px">${lakes.map(l => `<span class="tag"><i style="background:#7FB2C7"></i>${esc(l.name)}</span>`).join("")}</div>` : ""}`, lakes.length ? `${lakes.length} mapped` : "") : ""}
      ${Object.keys(groups).length ? card("Landforms & regions", "mountain", Object.entries(groups).map(([type, arr]) => `
        <div style="margin-bottom:12px"><div class="small" style="margin-bottom:5px">${esc(type)}</div>
        <div class="taglist">${arr.map(r => `<span class="tag"><i style="background:${REGION_COLOR[type] || "#A8762A"}"></i>${esc(r.name)}${r.share ? `<span class="small">${pct(r.share * 100, 0)}</span>` : ""}</span>`).join("")}</div></div>`).join("")) : ""}
      ${(ph.naturalResources || mineralGroups.length) ? card("Natural resources & minerals", "gem", `
        ${ph.naturalResources ? `<p class="prose">${T(ph.naturalResources)}</p>` : ""}
        ${mineralGroups.map(([g, arr]) => `<div style="margin-top:12px"><div class="small" style="margin-bottom:5px">${esc(g)}</div>
          <div class="taglist">${[...new Set(arr)].map(m => `<span class="tag"><i style="background:#8E5A2B"></i>${esc(m)}</span>`).join("")}</div></div>`).join("")}`,
        mineralGroups.length ? `${new Set(mineralGroups.flatMap(g => g[1])).size} resources` : "") : ""}
      ${card("Land cover", "leaf", donut(luParts, ""), "share of land")}
      ${env ? card("Environmental issues", "info", `<p class="prose">${T(env)}</p>`) : ""}`;
  }

  const BIOME_DESC = {
    "Tundra": "Cold, treeless ground with permafrost, mosses and lichens. Polar deserts are the driest tundra.",
    "Tropical & Subtropical Moist Broadleaf Forests": "The rainforest belt: hot, wet and layered with canopy, epiphytes and immense biodiversity.",
    "Mediterranean Forests, Woodlands & Scrub": "Dry summers and mild wet winters; olive, cork oak and aromatic scrub.",
    "Deserts & Xeric Shrublands": "Sparse vegetation adapted to drought — from sand seas to cold high-altitude deserts.",
    "Temperate Grasslands, Savannas & Shrublands": "The world's breadbaskets and steppes: deep soils, grasses, few trees. Includes pampas and prairie.",
    "Boreal Forests/Taiga": "The northern conifer belt — spruce, fir and pine over peat and permafrost.",
    "Temperate Conifer Forests": "Mountain and coastal conifer forests, often fog-fed and fire-shaped.",
    "Temperate Broadleaf & Mixed Forests": "Deciduous oak, beech and maple forests of the temperate mid-latitudes.",
    "Montane Grasslands & Shrublands": "High-altitude moorland, páramo and alpine meadow above the treeline.",
    "Mangroves": "Salt-tolerant coastal forests that buffer storms and nurse fisheries.",
    "Flooded Grasslands & Savannas": "Seasonally inundated grasslands such as the Pantanal and Okavango.",
    "Tropical & Subtropical Grasslands, Savannas & Shrublands": "Savanna: grasses with scattered trees, shaped by fire and grazing.",
    "Tropical & Subtropical Dry Broadleaf Forests": "Monsoon forests that drop their leaves in the dry season.",
    "Tropical & Subtropical Coniferous Forests": "Warm-climate pine and juniper forests, often on poor soils.",
    "N/A": "Unclassified or water."
  };

  function tabBiomes(c) {
    const list = (BIOME[c.iso3] || []).filter(b => b.name !== "N/A");
    if (!list.length) return card("Biomes", "leaf", `<p class="small">No biome composition is available for this territory.</p>`);
    const stack = `<div style="display:flex;height:16px;border-radius:99px;overflow:hidden;margin-bottom:14px">${list.map(b => `<div style="width:${b.pct}%;background:${b.color}" title="${esc(b.name)} ${b.pct}%"></div>`).join("")}</div>`;
    return card("Biome composition", "leaf", `
      ${stack}
      ${bars(list.map(b => ({ label: b.name.replace("Tropical & Subtropical", "Trop. & Subtrop.").replace("Temperate", "Temp."), value: b.pct, color: b.color, text: pct(b.pct, 1) })))}
      <div class="small" style="margin-top:12px">Measured by area from the RESOLVE Ecoregions 2017 map, weighted by latitude.</div>`, `${list.length} biomes`) +
      card("What these biomes mean", "info", list.map(b => `<div style="display:flex;gap:10px;padding:9px 0;border-bottom:1px dotted var(--line)">
        <i style="width:11px;height:11px;border-radius:3px;background:${b.color};flex:none;margin-top:4px"></i>
        <div><strong style="font-size:12.5px">${esc(b.name)}</strong><div class="small" style="line-height:1.5;margin-top:2px">${esc(BIOME_DESC[b.name] || "")}</div></div></div>`).join(""));
  }

  const MINERAL_COLORS = { "Energy": "#8E5A2B", "Base & industrial metals": "#5E7C8A", "Precious metals": "#B98726", "Industrial & agricultural minerals": "#7C8B5A", "Gemstones": "#8A4A6B", "Biological & water resources": "#3C6A44", "Other": "#8a7a63" };

  // Factbook lists some resources twice (hydropower as energy and as water); show each once.
  function mineralGroups(mins) {
    const seen = new Set();
    return Object.keys(mins).filter(k => (mins[k] || []).length).map(k => {
      const items = mins[k].filter(m => {
        const key = String(m).toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (!items.length) return "";
      const color = MINERAL_COLORS[k] || "#8a7a63";
      return `<div style="margin-bottom:12px"><div class="small" style="margin-bottom:5px;color:${MINERAL_COLORS[k] || "var(--muted)"}">${esc(k)}</div>
        <div class="taglist">${items.map(m => `<span class="tag min"><i style="background:${color}"></i>${esc(m)}</span>`).join("")}</div></div>`;
    }).join("");
  }

  function tabMinerals(c) {
    const ph = c.physical || {};
    const mins = ph.minerals || {};
    const keys = Object.keys(mins).filter(k => (mins[k] || []).length);
    const f = FEAT[c.iso3] || {};
    const mines = f.mines || [];
    return `
      ${card("What the ground gives", "gem", `
        ${ph.naturalResources ? `<p class="prose" style="margin-bottom:14px">${T(ph.naturalResources)}</p>` : ""}
        ${keys.length ? mineralGroups(mins) : `<p class="small">No mineral list is reported for this territory.</p>`}`)}
      ${mines.length ? card("Mining districts & named sites", "pin", `
        <div class="taglist">${mines.slice(0, 30).map(m => `<span class="tag"><i style="background:#8E5A2B"></i>${esc(m.name)}${m.material ? `<span class="small">${esc(m.material)}</span>` : ""}</span>`).join("")}</div>
        <div class="small" style="margin-top:10px">Named mines and mining districts from Wikidata, plotted on the country map.</div>`, `${mines.length} sites`) : ""}
      ${card("Industry built on extraction", "landmark", kv([
        ["Industries", c.economy && c.economy.industries ? T(c.economy.industries) : null],
        ["Agricultural products", c.economy && c.economy.agriculture ? T(c.economy.agriculture) : null],
        ["Exports", c.economy && c.economy.exports ? T(c.economy.exports) : null]
      ]))}`;
  }

  function tabTransport(c) {
    const t = c.transport || {}, s = c.stats || {};
    const rows = [
      ["Railways", t.railways],
      ["Roadways", t.roadways],
      ["Waterways", t.waterways],
      ["Pipelines", t.pipelines],
      ["Ports & terminals", t.ports],
      ["Merchant marine", t.merchantMarine]
    ].filter(r => r[1]);
    return `
      ${card("Networks", "train", `<div class="tiles">
        ${tile("Railways", t.railways ? esc(strip(t.railways)) : "—", "track length")}
        ${tile("Roadways", t.roadways ? esc(strip(t.roadways)) : "—", "total network")}
        ${tile("Airports", t.airports ? esc(strip(t.airports)) : "—", t.airportsPaved ? "paved: " + strip(t.airportsPaved) : "")}
        ${tile("Ports", t.portsCount ? esc(strip(t.portsCount)) : (t.ports ? String(strip(t.ports).split(",").length) : "—"), "named ports")}
        ${tile("Waterways", t.waterways ? esc(strip(t.waterways)) : "—", "navigable")}
        ${tile("Merchant fleet", t.merchantMarine ? esc(strip(t.merchantMarine)) : "—", "vessels")}
      </div>
      ${s.airPassengers ? `<div class="tiles" style="margin-top:9px">
        ${tile("Air passengers", compact(s.airPassengers), "per year")}
        ${tile("Container traffic", s.containerTeu ? compact(s.containerTeu) + " TEU" : "—", "port throughput")}
        ${tile("Mobile lines", s.mobilePer100 ? fmt(s.mobilePer100, 0) : "—", "per 100 people")}
      </div>` : ""}`)}
      ${t.ports ? card("Ports & harbours", "anchor", `<p class="prose">${T(t.ports)}</p>`) : ""}
      ${rows.length ? card("Transport dossier", "road", kv(rows.map(([k, val]) => [k, T(val)]))) : ""}`;
  }

  function tabCities(c) {
    const f = FEAT[c.iso3] || {};
    const map = {};
    (f.cities || []).forEach(x => { map[x.name.toLowerCase()] = x; });
    const list = (c.cities || []).map(x => {
      const m = map[x.name.toLowerCase()] || {};
      return { name: x.name, pop: x.pop || m.pop, capital: x.capital, lat: m.lat, lon: m.lon };
    });
    (f.cities || []).forEach(x => { if (!list.some(l => l.name.toLowerCase() === x.name.toLowerCase())) list.push({ name: x.name, pop: x.pop, capital: x.capital, lat: x.lat, lon: x.lon }); });
    list.sort((a, b) => (b.pop || 0) - (a.pop || 0));
    const top = list.slice(0, 14);
    const max = Math.max(...top.map(t => t.pop || 0), 1);
    const urban = c.people && c.people.Urbanization;
    return `
      ${card("Cities & towns", "city", top.length ? `<div class="citylist">${top.map((x, i) => `<div class="city">
        <div class="ci">${String(i + 1).padStart(2, "0")}</div>
        <div class="cn"><span>${esc(x.name)}</span>${x.capital ? `<span class="cap">capital</span>` : ""}</div>
        <div class="ct"><div class="cf" style="width:${Math.max(3, (x.pop || 0) / max * 100)}%"></div></div>
        <div class="cp">${x.pop ? compact(x.pop) : "—"}</div></div>`).join("")}</div>` : `<p class="small">No city list is available for this territory.</p>`, `${list.length} places`)}
      ${urban ? card("Urbanisation", "city", kv([
        ["Urban population", urban["urban population"] ? T(urban["urban population"]) : null],
        ["Rate of urbanisation", urban["rate of urbanization"] ? T(urban["rate of urbanization"]) : null],
        ["Major urban areas", c.people["Major urban areas - population"] ? T(c.people["Major urban areas - population"]) : null]
      ])) : ""}
      ${(f.cities || []).length ? `<div class="small">Coordinates for ${(f.cities || []).length} cities are plotted on the country map in the sidebar.</div>` : ""}`;
  }

  function tabParks(c) {
    const f = FEAT[c.iso3] || {};
    const parks = f.parks || [];
    if (!parks.length) return card("National parks", "tree", `<p class="small">No national parks are recorded for this territory in Wikidata.</p>`);
    return card("National parks & reserves", "tree", `
      <div class="parkgrid">${parks.map(p => `<div class="park">
        ${ic("tree", "pk-ico")}<b>${esc(p.name)}</b>
        <span>${p.area ? fmt(p.area) + " km²" : ""}${p.area && p.year ? " · " : ""}${p.year ? "est. " + p.year : ""}${!p.area && !p.year ? "protected area" : ""}</span>
      </div>`).join("")}</div>
      <div class="small" style="margin-top:12px">Showing ${parks.length} of ${f.parksTotal || parks.length} mapped protected areas. Locations appear as green dots on the map.</div>`, `${f.parksTotal || parks.length} total`);
  }

  function tabPeople(c) {
    const s = c.stats || {}, p = c.people || {};
    const age = p["Age structure"] || {};
    const ageRows = Object.entries(age).filter(([k]) => /years/.test(k)).map(([k, val]) => [k, T(val)]);
    const dep = p["Dependency ratios"] || {};
    return `
      ${card("The people", "users", `<div class="tiles">
        ${tile("Population", compact(s.population), s.popYear ? "est. " + s.popYear : "")}
        ${tile("Growth rate", s.popGrowth != null ? (s.popGrowth > 0 ? "+" : "") + fmt(s.popGrowth, 2) + "%" : "—", "per year")}
        ${tile("Median age", s.medianAge ? fmt(s.medianAge, 1) : "—", "years")}
        ${tile("Urban share", s.urbanPct != null ? pct(s.urbanPct, 0) : "—", "of population")}
        ${tile("Life expectancy", s.lifeExp ? fmt(s.lifeExp, 1) : "—", "years")}
        ${tile("Fertility", s.fertility ? fmt(s.fertility, 2) : "—", "births per woman")}
        ${tile("Literacy", s.literacy != null ? pct(s.literacy, 0) : "—", "adults")}
        ${tile("Net migration", p["Net migration rate"] ? esc(strip(p["Net migration rate"]).split(" ")[0]) : "—", "per 1,000")}
      </div>`)}
      ${ageRows.length ? card("Age structure", "chart", bars(ageRows.map(([k, val]) => ({ label: k, value: num(val) || 0, text: strip(val).split("(")[0] })), "var(--teal)")) : ""}
      ${card("Identity", "flag", kv([
        ["Nationality", p.Nationality ? T(`${p.Nationality.noun || ""}; ${p.Nationality.adjective || ""}`) : null],
        ["Languages", p.Languages ? T(p.Languages.Languages || p.Languages) : (c.languages || []).join(", ")],
        ["Religions", p.Religions ? T(p.Religions) : null],
        ["Ethnic groups", p["Ethnic groups"] ? T(p["Ethnic groups"]) : null],
        ["Population distribution", p["Population distribution"] ? T(p["Population distribution"]) : null]
      ]))}
      ${Object.keys(dep).length ? card("Dependency ratios", "chart", kv(Object.entries(dep).map(([k, val]) => [k, T(val)]))) : ""}`;
  }

  function tabGovernment(c) {
    const g = c.government || {};
    const an = g.anthem || {};
    const flagDesc = findKey(c.facts, /flag description/i);
    const leg = fb(c, "Government", "Legislative branch");
    const exec = fb(c, "Government", "Executive branch");
    return `
      ${card("The state", "landmark", kv([
        ["Government type", g.type ? T(g.type) : null],
        ["Head of state", g.headOfState && g.headOfState.name ? `<strong>${esc(g.headOfState.name)}</strong>${g.headOfState.since ? `<div class="small">since ${esc(g.headOfState.since)}</div>` : ""}` : null],
        ["Head of government", g.headOfGovernment && g.headOfGovernment.name ? `<strong>${esc(g.headOfGovernment.name)}</strong>${g.headOfGovernment.since ? `<div class="small">since ${esc(g.headOfGovernment.since)}</div>` : ""}` : null],
        ["Independence", g.independence ? T(g.independence) : null],
        ["Constitution", g.constitution ? T(g.constitution) : null],
        ["Legal system", g.legalSystem ? T(g.legalSystem) : null],
        ["Suffrage", g.suffrage ? T(g.suffrage) : null],
        ["National holiday", g.nationalHoliday ? T(g.nationalHoliday) : null]
      ]))}
      ${an.title ? `<div class="anthem">
        <div class="an-k">National anthem</div>
        <h4>${esc(an.title)}</h4>
        ${an.history ? `<p>${T(an.history)}</p>` : ""}
        ${an.credit ? `<div class="an-meta"><span>Words &amp; music: ${esc(strip(an.credit)).slice(0, 180)}</span></div>` : ""}
      </div>` : ""}
      ${(flagDesc || g.symbols || g.colors) ? card("Flag & symbols", "flag", `
        ${flagDesc ? `<p class="prose">${T(flagDesc)}</p>` : ""}
        <div style="margin-top:12px">${kv([["National symbols", g.symbols ? T(g.symbols) : null], ["National colours", g.colors ? T(g.colors) : null]])}</div>`) : ""}
      ${leg ? card("Legislature", "landmark", typeof leg === "string" ? `<p class="prose">${T(leg)}</p>` : kv(Object.entries(leg).map(([k, val]) => [k, T(val)]))) : ""}
      ${exec ? card("Executive branch", "crown", typeof exec === "string" ? `<p class="prose">${T(exec)}</p>` : kv(Object.entries(exec).map(([k, val]) => [k, T(val)]))) : ""}`;
  }

  function tabEconomy(c) {
    const e = c.economy || {}, s = c.stats || {};
    const comp = e.composition || {};
    const parts = [
      { label: "Agriculture", value: num(comp.agriculture), color: "#A9B77A" },
      { label: "Industry", value: num(comp.industry), color: "#8E5A2B" },
      { label: "Services", value: num(comp.services), color: "#5E8CA8" }
    ].filter(p => p.value != null);
    return `
      ${card("The economy", "coin", `<div class="tiles">
        ${tile("GDP (PPP)", s.gdpPpp ? "$" + compact(s.gdpPpp) : "—", "purchasing power")}
        ${tile("GDP per person", s.gdpPc ? "$" + fmt(s.gdpPc) : "—", "PPP, per year")}
        ${tile("Growth", e.growth ? esc(strip(e.growth).split(" ")[0]) : (s.gdpGrowth != null ? fmt(s.gdpGrowth, 1) + "%" : "—"), "real GDP")}
        ${tile("Inflation", e.inflation ? esc(strip(e.inflation).split(" ")[0]) : "—", "consumer prices")}
        ${tile("Unemployment", e.unemployment ? esc(strip(e.unemployment).split(" ")[0]) : "—", "labour force")}
        ${tile("Poverty", e.poverty ? esc(strip(e.poverty).split(" ")[0]) : "—", "below poverty line")}
      </div>`)}
      ${parts.length ? card("Structure of the economy", "chart", donut(parts, ""), "share of GDP") : ""}
      ${fb(c, "Economy", "Economic overview") ? card("Economic overview", "coin", `<p class="prose">${T(fb(c, "Economy", "Economic overview"))}</p>`) : ""}
      ${card("Trade & production", "chart", kv([
        ["Agricultural products", e.agriculture ? T(e.agriculture) : null],
        ["Industries", e.industries ? T(e.industries) : null],
        ["Exports", e.exports ? T(e.exports) : null],
        ["Imports", e.imports ? T(e.imports) : null],
        ["Export partners", fb(c, "Economy", "Exports - partners") ? T(fb(c, "Economy", "Exports - partners")) : null],
        ["Import partners", fb(c, "Economy", "Imports - partners") ? T(fb(c, "Economy", "Imports - partners")) : null]
      ]))}
      ${c.energy ? card("Energy", "sun", kv([
        ["Electricity access", c.energy.access ? T(c.energy.access) : null],
        ["Installed capacity", c.energy.production ? T(c.energy.production) : null],
        ...Object.entries(c.energy.sources || {}).map(([k, val]) => [k, T(val)])
      ])) : ""}`;
  }

  function flattenRows(obj, prefix = "", depth = 0) {
    const rows = [];
    if (!obj || depth > 2) return rows;
    Object.entries(obj).forEach(([k, val]) => {
      const label = prefix ? `${prefix} · ${k}` : k;
      if (val && typeof val === "object" && !Array.isArray(val)) rows.push(...flattenRows(val, label, depth + 1));
      else if (val != null && String(val).trim() !== "") rows.push([label, T(val)]);
    });
    return rows;
  }

  function tabDossier(c) {
    const sections = Object.entries(c.facts || {});
    if (!sections.length) return card("Full dossier", "bookmark", `<p class="small">No dossier is available for this territory.</p>`);
    return `<section class="card"><div class="card-h"><h3>${ic("bookmark")}The complete dossier</h3><span class="ch-note">${sections.length} chapters</span></div>
      <div class="card-b" style="padding-top:4px;padding-bottom:6px">
        ${sections.map(([name, obj], i) => {
          const rows = flattenRows(obj);
          if (!rows.length) return "";
          return `<details class="acc" ${i < 2 ? "open" : ""}><summary><span class="a-n">${String(i + 1).padStart(2, "0")}</span>${esc(name)}<span class="a-c">${ic("chevron")}</span></summary>
            <div class="acc-b">${kv(rows)}</div></details>`;
        }).join("")}
      </div></section>`;
  }

  function countrySide(c) {
    const f = FEAT[c.iso3] || {};
    const neighbours = (c.borders || []).map(b => BY3[b]).filter(Boolean);
    const same = COUNTRY.filter(x => x.continent === c.continent && x.iso3 !== c.iso3);
    const picks = [];
    for (let i = 0; i < 3 && same.length; i++) picks.push(same[(c.iso3.charCodeAt(1) * 7 + i * 37) % same.length]);
    return `<aside class="cside">
      <figure class="mapcard">
        <div class="mapframe">
          <img class="topo" src="assets/maps/topo/${c.iso3}.jpg" alt="Topographic map of ${esc(c.name)}">
          <div id="locator" style="position:absolute;inset:0"></div>
          <div class="m-badge">Relief · Equal Earth</div>
          <div class="m-ctrl"><a class="iconbtn" href="#/maps?focus=${c.iso3}" aria-label="Open full map" style="width:27px;height:27px">${ic("target")}</a></div>
        </div>
        <figcaption class="mapcap"><span>${esc(c.name)} · ${esc(c.iso3)}</span><a href="#/maps?focus=${c.iso3}">Open map</a></figcaption>
      </figure>
      <section class="card"><div class="card-h"><h3>${ic("layers")}Map layers</h3></div><div class="card-b tight">
        ${[["rivers", "Rivers"], ["parks", "National parks"], ["mines", "Mines"], ["cities", "Cities"]].map(([k, label]) => `<div class="toggle-row">${esc(label)}<button class="switch on" data-lay="${k}" aria-label="Toggle ${esc(label)}"></button></div>`).join("")}
      </div></section>
      ${neighbours.length ? `<section class="card"><div class="card-h"><h3>${ic("pin")}Neighbours</h3><span class="ch-note">${neighbours.length}</span></div><div class="card-b tight">
        <div class="mini-list">${neighbours.map(n => `<a class="mini" href="#/c/${n.iso3}"><img src="${flag(n.iso2)}" alt=""><div><b>${esc(n.name)}</b><span>${esc(n.capital ? n.capital.name : "")}</span></div></a>`).join("")}</div>
      </div></section>` : `<section class="card"><div class="card-h"><h3>${ic("pin")}Neighbours</h3></div><div class="card-b"><p class="small">${c.landlocked ? "Landlocked — no coastline." : "An island or isolated territory: no land borders."}</p></div></section>`}
      <section class="card"><div class="card-h"><h3>${ic("shuffle")}Also in ${esc(c.continent || "the atlas")}</h3></div><div class="card-b tight">
        <div class="mini-list">${picks.map(n => `<a class="mini" href="#/c/${n.iso3}"><img src="${flag(n.iso2)}" alt=""><div><b>${esc(n.name)}</b><span>${compact(n.stats.population)} people</span></div></a>`).join("")}</div>
      </div></section>
      <div class="small" style="padding:0 4px">Figures are the latest available from the CIA World Factbook and World Bank. Maps: Natural Earth, ETOPO1, RESOLVE Ecoregions.</div>
    </aside>`;
  }

  routes["country:mount"] = (seg, params) => {
    const c = BY3[(seg[0] || "").toUpperCase()];
    if (!c) return;
    const loc = M.renderLocator($("#locator"), c.iso3);
    $$("[data-lay]").forEach(sw => sw.addEventListener("click", () => {
      sw.classList.toggle("on");
      const on = sw.classList.contains("on");
      if (!loc) return;
      const g = { rivers: loc.gR, parks: loc.gP, mines: loc.gMines, cities: loc.gCity }[sw.dataset.lay];
      if (g) g.style.display = on ? "" : "none";
    }));
    $$(".tabs button").forEach(b => b.addEventListener("click", () => {
      $$(".tabs button").forEach(x => x.classList.toggle("on", x === b));
      $("#cTab").innerHTML = renderTab(c, b.dataset.tab);
      try { history.replaceState(null, "", `#/c/${c.iso3}?tab=${b.dataset.tab}`); } catch (_) { }
    }));
    const hm = $(".hist-more"), hb = $(".hist-body");
    if (hm && hb) hm.addEventListener("click", () => {
      const open = hb.classList.toggle("open");
      hm.textContent = open ? "Show less" : "Read the full history";
    });
    const ex = $('[data-action="explore"]');
    if (ex) ex.addEventListener("click", () => {
      if (explored.has(c.iso3)) { explored.delete(c.iso3); toast(`${c.name} removed from field notes`); }
      else { explored.add(c.iso3); toast(`${c.name} added to field notes`); }
      saveExplored();
      ex.className = "btn " + (explored.has(c.iso3) ? "terra" : "primary");
      ex.innerHTML = `${ic(explored.has(c.iso3) ? "check" : "bookmark")} ${explored.has(c.iso3) ? "Explored" : "Mark explored"}`;
    });
    const sh = $('[data-action="share"]');
    if (sh) sh.addEventListener("click", async () => {
      const url = location.origin + location.pathname + `#/c/${c.iso3}`;
      try {
        if (navigator.share) await navigator.share({ title: `${c.name} — Meridian`, url });
        else { await navigator.clipboard.writeText(url); toast("Link copied"); }
      } catch (e) { toast("Could not share"); }
    });
  };

  /* ---------- maps page ---------- */
  const LAYERS = [
    ["political", "Political", "flag"], ["terrain", "Terrain", "mountain"], ["biomes", "Biomes", "leaf"],
    ["population", "Population", "users"], ["density", "Density", "chart"], ["area", "Land area", "ruler"],
    ["gdpPc", "GDP per person", "coin"], ["lifeExp", "Life expectancy", "thermometer"], ["forestPct", "Forest cover", "tree"],
    ["urbanPct", "Urban share", "city"], ["literacy", "Literacy", "book"], ["medianAge", "Median age", "clock"],
    ["internetPct", "Internet use", "globe"], ["electricityAccess", "Electricity", "sun"], ["fertility", "Fertility", "users"],
    ["popGrowth", "Population growth", "chart"]
  ];
  let mapInst = null;

  routes.maps = (seg, params) => {
    const focus = (params.get("focus") || "").toUpperCase();
    const layer = layerParam(params);
    return `<div class="maps-page">
      <aside class="maps-side" id="mapsSide">
        <div class="ms-block"><h3>Base map</h3>
          <div class="layer-list" id="layerList">
            ${LAYERS.map(([k, label, icon]) => `<button data-layer="${k}" class="${k === layer ? "on" : ""}">${ic(icon)}${esc(label)}${k === "terrain" ? "<small>relief</small>" : ""}${k === "biomes" ? "<small>14</small>" : ""}</button>`).join("")}
          </div>
        </div>
        <div class="ms-block"><h3>Overlays</h3>
          ${[["rivers", "Rivers"], ["lakes", "Lakes"], ["labels", "Landform labels"], ["cities", "Cities"], ["parks", "National parks"], ["mines", "Mines"], ["graticule", "Graticule"], ["borders", "Borders"]].map(([k, label]) => `<div class="toggle-row">${esc(label)}<button class="switch ${["rivers", "lakes", "labels", "graticule", "borders"].includes(k) ? "on" : ""}" data-toggle="${k}" aria-label="Toggle ${esc(label)}"></button></div>`).join("")}
        </div>
        <div class="ms-block"><h3>Legend</h3><div id="mapLegend"></div></div>
        <div class="ms-block"><div class="small">Click any country for a quick card, then open its full profile. Scroll or pinch to zoom; drag to pan.</div></div>
      </aside>
      <div class="map-stage" id="mapStage">
        <svg class="bigmap" id="bigmap" role="img" aria-label="World map"></svg>
        <div class="map-hud"><div class="mh-title" id="mhTitle">Political map</div><div class="mh-sub">Equal Earth projection · offline</div><a class="mh-focus" id="mhFocus" hidden></a></div>
        <div class="map-search">${ic("search")}<input id="mapSearch" placeholder="Fly to a country…" autocomplete="off"></div>
        <div class="map-ctrl">
          <button data-zoom="in" aria-label="Zoom in">${ic("plus")}</button>
          <button data-zoom="out" aria-label="Zoom out">${ic("minus")}</button>
          <button data-zoom="reset" aria-label="Reset view">${ic("target")}</button>
        </div>
        <div class="map-legend" id="mapLegendBox"></div>
        <div class="map-tip" id="mapTip"></div>
        <div class="map-pop" id="mapPop"></div>
        <button class="map-side-toggle" id="mapSideToggle">${ic("layers")} Layers</button>
      </div>
    </div>`;
  };

  const BIOME_SHORT = {
    "Tundra": "Tundra",
    "Tropical & Subtropical Moist Broadleaf Forests": "Tropical moist forest",
    "Mediterranean Forests, Woodlands & Scrub": "Mediterranean",
    "Deserts & Xeric Shrublands": "Desert",
    "Temperate Grasslands, Savannas & Shrublands": "Temperate grass",
    "Boreal Forests/Taiga": "Boreal taiga",
    "Temperate Conifer Forests": "Temperate conifer",
    "Temperate Broadleaf & Mixed Forests": "Temperate broadleaf",
    "Montane Grasslands & Shrublands": "Montane grass",
    "Mangroves": "Mangroves",
    "Flooded Grasslands & Savannas": "Flooded grass",
    "Tropical & Subtropical Grasslands, Savannas & Shrublands": "Tropical savanna",
    "Tropical & Subtropical Dry Broadleaf Forests": "Tropical dry forest",
    "Tropical & Subtropical Coniferous Forests": "Tropical conifer"
  };
  const shortBiome = k => BIOME_SHORT[k] || k;

  function legendFor(key, dom) {
    const box = $("#mapLegend"), box2 = $("#mapLegendBox");
    if (!box) return;
    let html = "";
    if (key === "biomes") {
      const items = Object.entries((A.biomes && A.biomes.legend) || {}).filter(([k]) => k !== "N/A");
      html = `<div class="legend"><div class="legend-title">Biome</div><div class="legend-items">${items.map(([k, col]) => `<div><i style="background:${col}"></i>${esc(k)}</div>`).join("")}</div></div>`;
      if (box2) box2.innerHTML = `<div class="ml-t">Biomes</div><div class="ml-items">${items.map(([k, col]) => `<div><i style="background:${col}"></i>${esc(shortBiome(k))}</div>`).join("")}</div>`;
    } else if (key === "political") {
      const items = CONT_ORDER.map(k => [k, (CONT[k] || {}).color || "#999"]);
      html = `<div class="legend"><div class="legend-title">Continent</div><div class="legend-items">${items.map(([k, col]) => `<div><i style="background:${col}"></i>${esc(k)}</div>`).join("")}</div></div>`;
      if (box2) box2.innerHTML = `<div class="ml-t">Continents</div><div class="ml-items">${items.map(([k, col]) => `<div><i style="background:${col}"></i>${esc(k)}</div>`).join("")}</div>`;
    } else if (key === "terrain") {
      html = `<div class="legend"><div class="legend-title">Relief</div><div class="legend-ramp" style="background:linear-gradient(90deg,#BFE0E8,#CFE0B4,#D6D298,#D3B57C,#A1765C,#D5D2CE,#fff)"></div><div class="legend-ticks"><span>0 m</span><span>2 000</span><span>5 000+</span></div><div class="small" style="margin-top:6px">Hypsometric tints and hillshade from ETOPO1.</div></div>`;
      if (box2) box2.innerHTML = `<div class="ml-t">Elevation</div><div class="ml-ramp" style="background:linear-gradient(90deg,#BFE0E8,#CFE0B4,#D6D298,#D3B57C,#A1765C,#D5D2CE)"></div><div class="ml-ticks"><span>0</span><span>2 000</span><span>5 000 m</span></div>`;
    } else if (dom) {
      const m = M.METRICS[key];
      const ramp = m.ramp === "cool" ? "linear-gradient(90deg,#E4E8DC,#7FB2A6,#1F5A55)" : "linear-gradient(90deg,#EDE3C9,#DCA65E,#BE4E2B,#6E2413)";
      html = `<div class="legend"><div class="legend-title">${esc(m.label)}</div><div class="legend-ramp" style="background:${ramp}"></div>
        <div class="legend-ticks"><span>${esc(m.fmt(dom.lo))}</span><span>${esc(m.fmt((dom.lo + dom.hi) / 2))}</span><span>${esc(m.fmt(dom.hi))}</span></div>
        <div class="small" style="margin-top:6px">${esc(m.unit)} · ${m.scale === "log" ? "log scale" : "linear scale"}</div></div>`;
      if (box2) box2.innerHTML = `<div class="ml-t">${esc(m.label)}</div><div class="ml-ramp" style="background:${ramp}"></div><div class="ml-ticks"><span>${esc(m.fmt(dom.lo))}</span><span>${esc(m.fmt(dom.hi))}</span></div>`;
    }
    box.innerHTML = html;
  }

  // `?base=relief` is the friendly spelling used by links elsewhere in the app.
  function layerParam(params) {
    let key = (params.get("layer") || params.get("base") || "political").toLowerCase();
    if (key === "relief" || key === "topo") key = "terrain";
    return LAYERS.some(([k]) => k === key) ? key : "political";
  }

  routes["maps:mount"] = (seg, params) => {
    const stage = $("#mapStage"), svg = $("#bigmap");
    if (!stage || !svg) return;
    let layer = layerParam(params);
    const pop = $("#mapPop"), tip = $("#mapTip");
    const placePop = (iso3, cx, cy) => {
      const c = BY3[iso3]; if (!c) { pop.classList.remove("on"); return; }
      pop.innerHTML = `<div class="mp-flag"><img src="${flag(c.iso2)}" alt=""></div><div class="mp-b">
        <h4>${esc(c.name)}</h4><div class="mp-m">${esc(c.capital ? c.capital.name : "")} · ${esc(c.continent || "")}</div>
        <div class="mp-stats"><span>${compact(c.stats.population)} people</span><span>${compact(c.stats.areaKm2)} km²</span></div>
        <a class="mp-go" href="#/c/${c.iso3}">Open full profile ${ic("arrow")}</a></div>`;
      const r = stage.getBoundingClientRect();
      let x = cx - r.left + 14, y = cy - r.top - 30;
      x = Math.max(8, Math.min(r.width - 262, x));
      y = Math.max(8, Math.min(r.height - 210, y));
      pop.style.left = x + "px"; pop.style.top = y + "px";
      pop.classList.add("on");
    };
    mapInst = new M.AtlasMap(svg, {
      onSelect: (iso3, e) => {
        if (!iso3) { pop.classList.remove("on"); mapInst.select(null); return; }
        mapInst.select(iso3);
        placePop(iso3, e.clientX, e.clientY);
      },
      onHover: h => {
        if (!h) { tip.classList.remove("on"); return; }
        const c = BY3[h.iso3]; if (!c) { tip.classList.remove("on"); return; }
        const r = stage.getBoundingClientRect();
        tip.textContent = c.name;
        tip.style.left = (h.x - r.left) + "px";
        tip.style.top = (h.y - r.top) + "px";
        tip.classList.add("on");
      },
      onLayer: (key, dom) => {
        legendFor(key, dom);
        const m = M.METRICS[key];
        $("#mhTitle").textContent = m ? m.label : key === "terrain" ? "Terrain" : key === "biomes" ? "Biomes" : "Political map";
      }
    });
    mapInst.setBase(layer);
    legendFor(layer, M.METRICS[layer] ? M.domain(M.METRICS[layer]) : null);

    $$("#layerList button").forEach(b => b.addEventListener("click", () => {
      layer = b.dataset.layer;
      $$("#layerList button").forEach(x => x.classList.toggle("on", x === b));
      mapInst.setBase(layer);
    }));
    $$("[data-toggle]").forEach(sw => sw.addEventListener("click", () => {
      const k = sw.dataset.toggle;
      sw.classList.toggle("on");
      mapInst.layers[k] = sw.classList.contains("on");
      mapInst.applyLayers();
    }));
    $$("[data-zoom]").forEach(b => b.addEventListener("click", () => {
      const z = b.dataset.zoom;
      if (z === "reset") { mapInst.fit(); pop.classList.remove("on"); if (chip) chip.hidden = true; }
      else {
        const f = z === "in" ? 0.62 : 1.6;
        const v = mapInst.vb;
        const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
        const nw = v.w * f;
        mapInst.animateTo({ x: cx - nw / 2, y: cy - nw * (M.YB / M.XB) / 2, w: nw, h: nw * (M.YB / M.XB) }, true);
      }
    }));
    const ms = $("#mapSearch");
    if (ms) ms.addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      const q = ms.value.trim().toLowerCase();
      const c = COUNTRY.find(x => x.name.toLowerCase().startsWith(q)) || COUNTRY.find(x => x.name.toLowerCase().includes(q));
      if (c) { mapInst.flyToISO(c.iso3); mapInst.select(c.iso3); setTimeout(() => placePop(c.iso3, stage.getBoundingClientRect().left + stage.clientWidth / 2, stage.getBoundingClientRect().top + stage.clientHeight / 2), 650); ms.blur(); }
      else toast("No country found");
    });
    const st = $("#mapSideToggle"), side = $("#mapsSide");
    if (st) st.addEventListener("click", () => side.classList.toggle("open"));

    const chip = $("#mhFocus");
    const focus = (params.get("focus") || "").toUpperCase();
    if (focus && BY3[focus]) {
      const fc = BY3[focus];
      chip.hidden = false;
      chip.href = `#/c/${fc.iso3}`;
      chip.innerHTML = `${ic("back")}<span>${esc(fc.name)} profile</span>`;
      setTimeout(() => {
        mapInst.focusIso = focus;
        if (!mapInst.flyToISO(focus)) mapInst.fit();
        mapInst.select(focus);
        mapInst.gCountryLabels.style.display = mapInst.layers.labels ? "" : "none";
        mapInst._rs = null;
        mapInst.rescale();
      }, 180);
    }
    const onResize = () => { if (mapInst) { mapInst._rs = null; mapInst.rescale(); } };
    window.addEventListener("resize", onResize, { once: true });
  };

  /* ---------- compare ---------- */
  function pctRank(val, getter) {
    const arr = COUNTRY.map(getter).filter(x => x != null && isFinite(x)).sort((a, b) => a - b);
    if (val == null || !arr.length) return 0;
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] <= val) lo = mid + 1; else hi = mid; }
    return lo / arr.length;
  }
  const CMP_AXES = [
    ["Area", c => c.stats.areaKm2], ["Population", c => c.stats.population], ["Density", c => c.stats.density],
    ["Life expectancy", c => c.stats.lifeExp], ["GDP per person", c => c.stats.gdpPc], ["Forest cover", c => c.stats.forestPct]
  ];

  function radarSVG(a, b) {
    const size = 300, cx = 150, cy = 150, R = 108;
    const axes = CMP_AXES;
    const pt = (i, r) => {
      const ang = -Math.PI / 2 + i * 2 * Math.PI / axes.length;
      return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    };
    const rings = [0.25, 0.5, 0.75, 1].map(k => `<polygon class="grid" points="${axes.map((_, i) => pt(i, R * k).join(",")).join(" ")}"/>`).join("");
    const spokes = axes.map((_, i) => `<line class="axis" x1="${cx}" y1="${cy}" x2="${pt(i, R)[0]}" y2="${pt(i, R)[1]}"/>`).join("");
    const poly = c => axes.map(([label, get], i) => pt(i, Math.max(0.04, pctRank(get(c), get)) * R).join(",")).join(" ");
    const labels = axes.map(([label], i) => {
      const p = pt(i, R + 24);
      const c = Math.cos(-Math.PI / 2 + i * 2 * Math.PI / axes.length);
      const anchor = Math.abs(c) < 0.3 ? "middle" : c > 0 ? "start" : "end";
      return `<text class="lbl" x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle">${esc(label)}</text>`;
    }).join("");
    const dots = c => axes.map(([label, get], i) => {
      const p = pt(i, Math.max(0.04, pctRank(get(c), get)) * R);
      return `<circle class="dot" cx="${p[0]}" cy="${p[1]}" r="2.2" fill="${c.__col}"/>`;
    }).join("");
    a.__col = "#BE4E2B"; b.__col = "#205A55";
    return `<svg class="radar" viewBox="0 0 ${size} ${size}">${rings}${spokes}
      <polygon class="poly" points="${poly(a)}" fill="#BE4E2B" stroke="#BE4E2B"/>
      <polygon class="poly" points="${poly(b)}" fill="#205A55" stroke="#205A55"/>
      ${dots(a)}${dots(b)}${labels}</svg>
      <div class="radar-key"><span><i style="background:#BE4E2B"></i>${esc(a.name)}</span><span><i style="background:#205A55"></i>${esc(b.name)}</span></div>`;
  }

  function cmpRow(label, a, b, higherBetter = true, fmtFn = x => esc(String(x))) {
    if (a == null && b == null) return "";
    let aw = false, bw = false;
    if (typeof a === "number" && typeof b === "number") {
      if (a !== b) { aw = higherBetter ? a > b : a < b; bw = !aw; }
    }
    return `<div class="ct-r"><div class="cl">${esc(label)}</div><b class="${aw ? "win" : ""}">${a == null ? "—" : fmtFn(a)}</b><b class="${bw ? "win" : ""}">${b == null ? "—" : fmtFn(b)}</b></div>`;
  }

  routes.compare = (seg, params) => {
    const a = BY3[(params.get("a") || "KEN").toUpperCase()] || BY3.KEN;
    const b = BY3[(params.get("b") || "BRA").toUpperCase()] || BY3.BRA;
    const sA = a.stats, sB = b.stats;
    return `<div class="wrap page">
      <div class="kicker">Side by side</div>
      <h1 class="display" style="font-size:clamp(34px,5vw,56px);margin-top:10px">Two countries, one table.</h1>
      <p class="lede" style="margin-top:10px">Pick any pair. Bars and the radar show percentile rank among all ${COUNTRY.length} profiles, so a small island can be compared fairly with a continent.</p>
      <div class="cmp-head">
        <div class="cmp-slot" data-pick="a"><img src="${flag(a.iso2)}" alt=""><div><div class="cs-k">Country A</div><b>${esc(a.name)}</b><span>${esc(a.continent || "")} · ${compact(sA.population)} people</span></div></div>
        <div class="cmp-vs">vs</div>
        <div class="cmp-slot" data-pick="b"><img src="${flag(b.iso2)}" alt=""><div><div class="cs-k">Country B</div><b>${esc(b.name)}</b><span>${esc(b.continent || "")} · ${compact(sB.population)} people</span></div></div>
      </div>
      <div class="cmp-grid">
        <div class="cmp-table">
          <div class="ct-h"><div>Measure</div><div>${esc(a.name)}</div><div>${esc(b.name)}</div></div>
          ${cmpRow("Population", sA.population, sB.population, true, v => compact(v))}
          ${cmpRow("Area (km²)", sA.areaKm2, sB.areaKm2, true, v => compact(v))}
          ${cmpRow("Density (/km²)", sA.density, sB.density, false, v => fmt(v, 1))}
          ${cmpRow("Life expectancy", sA.lifeExp, sB.lifeExp, true, v => fmt(v, 1) + " yrs")}
          ${cmpRow("Median age", sA.medianAge, sB.medianAge, false, v => fmt(v, 1) + " yrs")}
          ${cmpRow("GDP per person", sA.gdpPc, sB.gdpPc, true, v => "$" + fmt(v))}
          ${cmpRow("Forest cover", sA.forestPct, sB.forestPct, true, v => pct(v))}
          ${cmpRow("Urban share", sA.urbanPct, sB.urbanPct, true, v => pct(v, 0))}
          ${cmpRow("Literacy", sA.literacy, sB.literacy, true, v => pct(v, 0))}
          ${cmpRow("Highest point", sA.highest && sA.highest.m, sB.highest && sB.highest.m, true, v => fmt(v) + " m")}
          ${cmpRow("National parks", (FEAT[a.iso3] || {}).parksTotal, (FEAT[b.iso3] || {}).parksTotal, true, v => fmt(v))}
          ${cmpRow("Rivers mapped", (FEAT[a.iso3] || {}).rivers.length, (FEAT[b.iso3] || {}).rivers.length, true, v => fmt(v))}
          <div class="ct-r"><div class="cl">Capital</div><b>${esc(a.capital ? a.capital.name : "—")}</b><b>${esc(b.capital ? b.capital.name : "—")}</b></div>
          <div class="ct-r"><div class="cl">Anthem</div><b style="font-size:10.5px">${esc(strip((a.government.anthem || {}).title || "—")).slice(0, 46)}</b><b style="font-size:10.5px">${esc(strip((b.government.anthem || {}).title || "—")).slice(0, 46)}</b></div>
        </div>
        <div class="radar-card">
          <div class="small" style="margin-bottom:6px">Percentile profile</div>
          ${radarSVG(a, b)}
          <div class="small" style="margin-top:8px;text-align:center">Six axes, ranked across the whole atlas.</div>
        </div>
      </div>
    </div>`;
  };

  routes["compare:mount"] = () => {
    $$("[data-pick]").forEach(el => el.addEventListener("click", () => {
      const slot = el.dataset.pick;
      openSearch("compare:" + slot);
    }));
  };

  /* ---------- quiz ---------- */
  const QUIZ_MODES = [
    ["capital", "Capitals", "flag", "Name the country from its capital city."],
    ["flag", "Flags", "flag", "Recognise the flag."],
    ["continent", "Continents", "globe", "Place the country on the right continent."],
    ["highest", "High points", "mountain", "Match the summit to its country."],
    ["anthem", "Anthems", "music", "Match the anthem title to the state."],
    ["park", "Parks", "tree", "Find the country of a national park."],
    ["currency", "Currencies", "coin", "Match the money to the country."]
  ];
  const QUIZ_LEN = 10;
  let quiz = { mode: null, qs: [], i: 0, score: 0, streak: 0, best: 0, answered: false, chosen: null };
  const quizBest = () => LS.get("quizBest", {});

  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };

  function makeQuestion(mode) {
    let pool = COUNTRY.filter(c => {
      if (mode === "capital") return c.capital && c.capital.name && c.stats.population;
      if (mode === "flag") return c.iso2;
      if (mode === "continent") return c.continent && c.continent !== "Antarctica";
      if (mode === "highest") return c.stats.highest && c.stats.highest.m > 500;
      if (mode === "anthem") return c.government && c.government.anthem && c.government.anthem.title;
      if (mode === "currency") return curList(c).length;
      return true;
    });
    const correct = pool[Math.floor(Math.random() * pool.length)];
    let q, sub = "", img = null, answerLabel = correct.name, explain = "";
    if (mode === "capital") {
      q = `Which country's capital is <b>${esc(correct.capital.name)}</b>?`;
      sub = "Capitals & countries";
      explain = `${correct.capital.name} is the capital of ${correct.name}.`;
    } else if (mode === "flag") {
      q = "Whose flag is this?";
      sub = "Flags of the world";
      img = flag(correct.iso2);
      explain = `That is the flag of ${correct.name}.`;
    } else if (mode === "continent") {
      q = `Which continent does <b>${esc(correct.name)}</b> belong to?`;
      sub = "Continents";
      answerLabel = correct.continent;
      explain = `${correct.name} lies in ${correct.continent}.`;
    } else if (mode === "highest") {
      q = `Which country has the summit <b>${esc(correct.stats.highest.name)}</b> (${fmt(correct.stats.highest.m)} m)?`;
      sub = "Highest points";
      explain = `${correct.stats.highest.name}, ${fmt(correct.stats.highest.m)} m, is the highest point of ${correct.name}.`;
    } else if (mode === "anthem") {
      const t = strip(correct.government.anthem.title).replace(/^"|"$/g, "");
      q = `Which country's anthem is <b>${esc(t)}</b>?`;
      sub = "National anthems";
      explain = `“${esc(t)}” is the national anthem of ${correct.name}.`;
    } else if (mode === "currency") {
      const cur = curList(correct)[0];
      q = `Which country uses the <b>${esc(cur.name)}</b>?`;
      sub = "Currencies";
      explain = `${correct.name} uses the ${cur.name}${cur.symbol ? ` (${cur.symbol})` : ""}.`;
    } else {
      const parks = Object.entries(FEAT).filter(([, f]) => (f.parks || []).length).map(([iso]) => iso);
      const iso = parks[Math.floor(Math.random() * parks.length)];
      const pc = BY3[iso], f = FEAT[iso];
      const park = f.parks[Math.floor(Math.random() * Math.min(10, f.parks.length))];
      q = `In which country is <b>${esc(park.name)}</b>?`;
      sub = "National parks";
      const right = pc;
      explain = `${park.name} is in ${pc.name}.`;
      const opts = [right.name, ...shuffle(COUNTRY.filter(c => c.iso3 !== right.iso3 && c.continent === right.continent).slice(0, 30)).slice(0, 3).map(c => c.name)];
      while (opts.length < 4) { const c = COUNTRY[Math.floor(Math.random() * COUNTRY.length)]; if (!opts.includes(c.name)) opts.push(c.name); }
      return { q, sub, img: null, options: shuffle(opts), answer: right.name, explain };
    }
    let opts;
    if (mode === "continent") {
      opts = shuffle([...new Set([correct.continent, ...shuffle(["Africa", "Asia", "Europe", "North America", "South America", "Oceania"]).slice(0, 3)])]);
    } else {
      const same = COUNTRY.filter(c => c.iso3 !== correct.iso3 && c.continent === correct.continent);
      const others = COUNTRY.filter(c => c.iso3 !== correct.iso3 && c.continent !== correct.continent);
      opts = [correct.name, ...shuffle(same).slice(0, 2).map(c => c.name), ...shuffle(others).slice(0, 1).map(c => c.name)];
      while (opts.length < 4) { const c = COUNTRY[Math.floor(Math.random() * COUNTRY.length)]; if (!opts.includes(c.name)) opts.push(c.name); }
      opts = shuffle([...new Set(opts)]).slice(0, 4);
      if (!opts.includes(correct.name)) opts[0] = correct.name;
    }
    return { q, sub, img, options: opts, answer: answerLabel, explain };
  }

  function startQuiz(mode) {
    quiz = { mode, qs: Array.from({ length: QUIZ_LEN }, () => makeQuestion(mode)), i: 0, score: 0, streak: 0, answered: false, chosen: null, best: (quizBest()[mode] || 0) };
    renderQuiz();
  }

  function quizIntro() {
    const best = quizBest();
    return `<div class="qintro"><div class="kicker" style="justify-content:center">Field test</div>
      <h1>How well do you know the world?</h1>
      <p>Ten questions, drawn from the same data as the atlas. No timer, no penalty — just the pleasure of recognising a place.</p>
      <div class="mode-grid">${QUIZ_MODES.map(([k, label, icon, desc]) => `<button class="mode" data-mode="${k}">${ic(icon)}<b>${esc(label)}</b><span>${esc(desc)}</span>${best[k] ? `<span style="color:var(--teal);margin-top:4px">best ${best[k]}/${QUIZ_LEN}</span>` : ""}</button>`).join("")}</div>
      <div class="small">Questions are generated offline from the atlas. Every answer includes a short explanation.</div></div>`;
  }

  function quizQuestion() {
    const q = quiz.qs[quiz.i];
    return `<div class="quiz-top"><button class="btn sm ghost" data-quiz="quit">${ic("back")} Modes</button>
      <div class="qprogress"><i style="width:${(quiz.i) / QUIZ_LEN * 100}%"></i></div>
      <div class="qcount">${quiz.i + 1} / ${QUIZ_LEN}</div></div>
      <div class="qcard">
        <div class="kicker plain">${esc(q.sub)}</div>
        <div class="qprompt">${q.q}</div>
        ${q.img ? `<img class="qflag" src="${q.img}" alt="Flag to identify">` : ""}
        <div class="qopts">${q.options.map((o, i) => {
          let cls = "opt";
          if (quiz.answered) {
            cls += " disabled";
            if (o === q.answer) cls += " correct";
            else if (o === quiz.chosen) cls += " wrong";
          }
          return `<button class="${cls}" data-opt="${esc(o)}"><span class="ol">${String.fromCharCode(65 + i)}</span>${esc(o)}</button>`;
        }).join("")}</div>
        ${quiz.answered ? `<div class="qfeed ${quiz.chosen === q.answer ? "" : "bad"}"><div class="qf-ico">${ic(quiz.chosen === q.answer ? "check" : "info")}</div>
          <p>${quiz.chosen === q.answer ? "<b>Correct.</b> " : `<b>Not quite.</b> The answer is ${esc(q.answer)}. `}${q.explain}</p>
          <button class="btn sm primary qnext" data-quiz="next">${quiz.i === QUIZ_LEN - 1 ? "See result" : "Next"} ${ic("arrow")}</button></div>` : ""}
      </div>`;
  }

  function quizResult() {
    const pctScore = Math.round(quiz.score / QUIZ_LEN * 100);
    const C = 2 * Math.PI * 62;
    const best = quizBest(); best[quiz.mode] = Math.max(best[quiz.mode] || 0, quiz.score); LS.set("quizBest", best);
    const msg = pctScore >= 90 ? "Cartographer." : pctScore >= 70 ? "Well travelled." : pctScore >= 50 ? "Promising." : "Keep the atlas open.";
    return `<div class="qcard" style="text-align:center">
      <div class="kicker" style="justify-content:center">Result</div>
      <div class="score-ring"><svg viewBox="0 0 150 150"><circle class="bg" cx="75" cy="75" r="62"/>
        <circle class="fg" cx="75" cy="75" r="62" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - quiz.score / QUIZ_LEN)}"/></svg>
        <div class="val"><b>${quiz.score}/${QUIZ_LEN}</b><span>${pctScore}%</span></div></div>
      <h2 class="display" style="font-size:30px">${esc(msg)}</h2>
      <p class="small" style="margin-top:6px">Mode: ${esc((QUIZ_MODES.find(m => m[0] === quiz.mode) || [])[1] || "")} · best ${best[quiz.mode] || 0}/${QUIZ_LEN}</p>
      <div class="qresult-actions">
        <button class="btn primary" data-quiz="again">${ic("shuffle")} Play again</button>
        <button class="btn ghost" data-quiz="quit">${ic("grid")} Other modes</button>
        <a class="btn ghost" href="#/atlas">${ic("atlas")} Back to atlas</a>
      </div></div>`;
  }

  function renderQuiz() {
    const box = $("#quizBox"); if (!box) return;
    box.innerHTML = !quiz.mode ? quizIntro() : quiz.i >= QUIZ_LEN ? quizResult() : quizQuestion();
  }

  routes.quiz = () => `<div class="wrap page"><div class="quiz-wrap"><div id="quizBox"></div></div></div>`;
  routes["quiz:mount"] = () => {
    renderQuiz();
    const box = $("#quizBox");
    box.addEventListener("click", e => {
      const modeBtn = e.target.closest("[data-mode]");
      if (modeBtn) { startQuiz(modeBtn.dataset.mode); return; }
      const opt = e.target.closest("[data-opt]");
      if (opt && !quiz.answered) {
        const q = quiz.qs[quiz.i];
        quiz.chosen = opt.dataset.opt;
        quiz.answered = true;
        if (quiz.chosen === q.answer) { quiz.score++; quiz.streak++; } else quiz.streak = 0;
        renderQuiz(); return;
      }
      const act = e.target.closest("[data-quiz]");
      if (!act) return;
      const a = act.dataset.quiz;
      if (a === "next") { quiz.i++; quiz.answered = false; quiz.chosen = null; renderQuiz(); }
      else if (a === "quit") { quiz.mode = null; renderQuiz(); }
      else if (a === "again") startQuiz(quiz.mode);
    });
  };

  /* ---------- field notes ---------- */
  routes.field = () => {
    const total = COUNTRY.length, done = explored.size;
    const byCont = CONT_ORDER.map(k => {
      const all = COUNTRY.filter(c => c.continent === k);
      const got = all.filter(c => explored.has(c.iso3)).length;
      return { k, all: all.length, got, color: (CONT[k] || {}).color || "#8a7a63" };
    }).filter(x => x.all);
    const recentC = recent.map(i => BY3[i]).filter(Boolean);
    const best = quizBest();
    const quizPlayed = Object.keys(best).length;
    const ach = [
      ["first", "First stamp", "Mark your first country as explored.", done >= 1],
      ["ten", "Ten countries", "Ten stamps in the field notes.", done >= 10],
      ["quarter", "A quarter of the world", "Explore 25% of the atlas.", done >= total * 0.25],
      ["half", "Half the world", "Explore 50% of the atlas.", done >= total * 0.5],
      ["cont", "Continental sweep", "Complete every country on one continent.", byCont.some(x => x.got === x.all && x.all > 3)],
      ["seven", "Seven continents", "Visit at least one country on each continent.", byCont.filter(x => x.got > 0).length >= 6],
      ["quiz", "Field test", "Finish a quiz round.", quizPlayed > 0],
      ["quiz9", "Cartographer", "Score 9 or better in any quiz mode.", Object.values(best).some(v => v >= 9)]
    ];
    return `<div class="wrap page">
      <div class="field-hero">
        <div><div class="kicker">Field notes</div><h1>Your own atlas.</h1>
          <p>Stamp countries as you read them. The rings show how much of each continent you have covered. Everything stays on this device.</p></div>
        <div style="text-align:right"><div class="display" style="font-size:56px;line-height:1">${done}<span style="font-size:20px;color:var(--muted)"> / ${total}</span></div>
          <div class="small">countries explored</div></div>
      </div>
      <div class="ring-grid">
        ${byCont.map(x => {
          const r = 19, C = 2 * Math.PI * r, p = x.all ? x.got / x.all : 0;
          return `<div class="ring" style="--rc:${x.color}"><svg viewBox="0 0 46 46"><circle class="rc" cx="23" cy="23" r="${r}"/>
            <circle class="rf" cx="23" cy="23" r="${r}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}"/></svg>
            <div><b>${x.got}/${x.all}</b><span>${esc(x.k)}</span></div></div>`;
        }).join("")}
      </div>
      <div class="cmp-grid" style="margin-top:18px">
        <section class="card"><div class="card-h"><h3>${ic("check")}Achievements</h3><span class="ch-note">${ach.filter(a => a[3]).length}/${ach.length}</span></div>
          <div class="card-b">${ach.map(a => `<div class="ach ${a[3] ? "got" : ""}"><div class="ai">${ic(a[3] ? "check" : "bookmark")}</div>
            <div><b>${esc(a[1])}</b><span>${esc(a[2])}</span></div><div class="ast">${a[3] ? "earned" : "locked"}</div></div>`).join("")}</div></section>
        <div class="stack gap14">
          <section class="card"><div class="card-h"><h3>${ic("clock")}Recently opened</h3></div><div class="card-b tight">
            ${recentC.length ? `<div class="mini-list">${recentC.map(c => `<a class="mini" href="#/c/${c.iso3}"><img src="${flag(c.iso2)}" alt=""><div><b>${esc(c.name)}</b><span>${esc(c.continent || "")} · ${compact(c.stats.population)}</span></div></a>`).join("")}</div>` : `<p class="small">Nothing yet. Open a country from the atlas and it will appear here.</p>`}
          </div></section>
          <section class="card"><div class="card-h"><h3>${ic("spark")}Quiz bests</h3></div><div class="card-b">
            ${quizPlayed ? QUIZ_MODES.filter(m => best[m[0]]).map(m => `<div class="bar-row"><div class="bl">${esc(m[1])}</div><div class="bt"><div class="bf" style="width:${best[m[0]] / QUIZ_LEN * 100}%"></div></div><div class="bv">${best[m[0]]}/10</div></div>`).join("") : `<p class="small">No rounds yet. <a href="#/quiz" style="color:var(--terra)">Take the field test</a>.</p>`}
          </div></section>
          <button class="btn ghost" id="resetField" style="align-self:flex-start">${ic("close")} Reset field notes</button>
        </div>
      </div>
    </div>`;
  };

  routes["field:mount"] = () => {
    const b = $("#resetField");
    if (b) b.addEventListener("click", () => {
      if (!confirm("Clear all explored countries and quiz bests on this device?")) return;
      explored = new Set(); recent = []; LS.set("explored", []); LS.set("recent", []); LS.set("quizBest", {});
      render(); toast("Field notes cleared");
    });
  };

  /* ---------- about ---------- */
  routes.about = () => `<div class="wrap page">
    <div class="about-hero"><div class="kicker">About &amp; data</div>
      <h1>A small atlas with<br>serious sources.</h1>
      <p class="lede" style="margin-top:14px">Meridian is an offline field atlas. It bundles ${COUNTRY.length} country profiles, 244 boundary shapes, 239 relief maps, a global biome raster and thousands of physical features into one app that works without a network.</p></div>
    <div class="about-grid">${(META.sources || []).map(s => `<div class="src"><div><b>${esc(s.name)}</b><p>${esc(s.note)} · ${esc(s.license)}</p></div><a href="${esc(s.url)}" target="_blank" rel="noopener">Source</a></div>`).join("")}</div>
    <div class="card" style="margin-top:18px"><div class="card-h"><h3>${ic("info")}How it is built</h3></div><div class="card-b"><div class="prose">
      <p><strong>Maps.</strong> Country boundaries come from Natural Earth (1:50m, with 1:10m for small territories). Everything is projected into the Equal Earth projection in the browser, so borders, rivers and relief line up exactly.</p>
      <p><strong>Relief.</strong> The global and country relief images are rendered from NOAA ETOPO1 one-arc-minute elevation: hypsometric tints, a northwest hillshade and a light unsharp mask. The same projection and bounding boxes are used for the vector overlays.</p>
      <p><strong>Biomes.</strong> Biome shares are measured by rasterising the RESOLVE Ecoregions 2017 map at 0.1° and weighting each cell by latitude.</p>
      <p><strong>Facts.</strong> Country narratives, government, transport and economic data come from the CIA World Factbook (public domain). World Bank indicators fill gaps. National parks come from Wikidata.</p>
      <p><strong>Offline.</strong> All data is embedded as JavaScript and all images are local files — no request ever leaves the device. The Android build loads the same folder from the APK assets, and terrain switches to a per-country relief raster once you are zoomed in, so the map stays sharp instead of upscaling one world image.</p>
    </div></div></div>
    <div class="card" style="margin-top:14px"><div class="card-h"><h3>${ic("download")}Take it with you</h3><span class="ch-note">Android</span></div><div class="card-b">
      <p class="prose">The whole atlas ships as a single Android app. No network, no accounts, no tracking — 250 country profiles, relief maps and the field test live inside the APK.</p>
      ${location.protocol === "file:"
        ? `<p class="prose" style="margin-top:10px"><strong>You are reading this inside the installed app.</strong> Everything is already on this device, so there is nothing to download. To update, open the web atlas and install the newest APK over this one — field notes are kept.</p>`
        : `<a class="btn" style="margin-top:12px" href="download/meridian.apk" download>${ic("download")}Download the APK · 13 MB</a>
      <p class="prose" style="margin-top:8px;color:var(--muted);font-size:13px">Android 5.0+ · signed for in-place updates · version 1.3.0</p>`}
    </div></div>
    <div class="card" style="margin-top:14px"><div class="card-h"><h3>${ic("compass")}Credits</h3></div><div class="card-b"><div class="prose">
      <p>Typefaces: Bodoni Moda (display), Newsreader (long-form), Archivo (interface) and Space Mono (data) — all self-hosted, SIL Open Font License. Flags: flagcdn.com. Mine locations: Wikidata contributors (CC0).</p>
      <p>Meridian is an educational atlas. Borders are drawn for cartographic convenience and do not imply endorsement of any claim. Data may lag events; check the primary sources for decisions that matter.</p>
    </div></div></div>
  </div>`;

  /* ---------- search overlay ---------- */
  let searchMode = null, searchIdx = 0, searchHits = [];

  function openSearch(mode) {
    searchMode = mode || null;
    const ov = $("#searchOverlay"); if (!ov) return;
    ov.hidden = false;
    document.body.classList.add("noscroll");
    const inp = $("#searchInput");
    inp.value = ""; inp.focus();
    renderSearchResults("");
  }
  function closeSearch() {
    const ov = $("#searchOverlay"); if (!ov) return;
    ov.hidden = true;
    document.body.classList.remove("noscroll");
    searchMode = null;
  }
  function renderSearchResults(q) {
    const box = $("#searchResults"); if (!box) return;
    const { countries, other } = searchAll(q);
    searchHits = [...countries, ...other];
    searchIdx = 0;
    let html = "";
    if (countries.length) html += `<div class="sres-group">Countries</div>` + countries.map((c, i) => `<div class="sres ${i === 0 ? "on" : ""}" data-idx="${i}" data-iso3="${c.iso3}">
      ${c.flag ? `<img src="${flag(c.iso2)}" alt="">` : `<span class="sr-ico">${ic(c.icon || "globe")}</span>`}
      <div><b>${esc(c.name)}</b><span>${esc(c.sub)}</span></div><span class="sr-tag">${esc(c.t)}</span></div>`).join("");
    if (other.length) html += `<div class="sres-group">Parks, rivers &amp; landforms</div>` + other.map((c, i) => `<div class="sres ${countries.length + i === 0 ? "on" : ""}" data-idx="${countries.length + i}" data-iso3="${c.iso3}">
      <span class="sr-ico">${ic(c.icon || "pin")}</span><div><b>${esc(c.name)}</b><span>${esc(c.sub)}</span></div><span class="sr-tag">${esc(c.t)}</span></div>`).join("");
    box.innerHTML = html || `<div class="sres-group">No results</div><div class="sres"><span class="sr-ico">${ic("search")}</span><div><b>Nothing found</b><span>Try a country, capital, park or river name.</span></div></div>`;
    $$(".sres[data-iso3]").forEach(el => el.addEventListener("click", () => chooseSearch(el.dataset.iso3)));
  }
  function chooseSearch(iso3) {
    const mode = searchMode;
    closeSearch();
    if (mode && mode.startsWith("compare:")) {
      const slot = mode.split(":")[1];
      const { params } = parse();
      const a = slot === "a" ? iso3 : (params.get("a") || "KEN");
      const b = slot === "b" ? iso3 : (params.get("b") || "BRA");
      go(`#/compare?a=${a}&b=${b}`);
    } else {
      go(`#/c/${iso3}`);
    }
  }
  function moveSearch(d) {
    const items = $$(".sres[data-iso3]");
    if (!items.length) return;
    searchIdx = (searchIdx + d + items.length) % items.length;
    items.forEach((el, i) => el.classList.toggle("on", i === searchIdx));
    items[searchIdx].scrollIntoView({ block: "nearest" });
  }

  /* ---------- init ---------- */
  function init() {
    const boot = $("#boot");
    if (boot) setTimeout(() => boot.classList.add("done"), 380);

    if (!COUNTRY.length) {
      $("#view").innerHTML = `<div class="wrap page"><div class="empty">The atlas data could not be loaded. Please reinstall the app.</div></div>`;
      return;
    }

    $("#searchBtn").addEventListener("click", () => openSearch());
    $("#searchOverlay").addEventListener("click", e => { if (e.target.id === "searchOverlay") closeSearch(); });
    $$("[data-action='close-search']").forEach(b => b.addEventListener("click", closeSearch));
    const inp = $("#searchInput");
    inp.addEventListener("input", () => renderSearchResults(inp.value));
    inp.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); moveSearch(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveSearch(-1); }
      else if (e.key === "Enter") {
        const el = $(".sres.on[data-iso3]");
        if (el) chooseSearch(el.dataset.iso3);
      } else if (e.key === "Escape") closeSearch();
    });
    document.addEventListener("keydown", e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); }
      else if (e.key === "Escape" && !$("#searchOverlay").hidden) closeSearch();
    });
    window.addEventListener("hashchange", render);
    render();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => { });
    }
  }

  routes.c = routes.country;
  routes["c:mount"] = routes["country:mount"];

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
