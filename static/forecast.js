/* Spread-model panel: loads forecast weather, terrain and land cover on request and draws
   modelled isochrones. Everything shown here is a model scenario, never an observed fire front. */
(function() {
  'use strict';
  const fire = window.IgnisFireModel, spread = window.IgnisSpread, landcover = window.IgnisLandCover, RAD = Math.PI / 180;
  const COVER = {1: 'Grünland', 2: 'Acker', 3: 'Heide / Gebüsch / Moor', 4: 'Wald (als Laubwald gerechnet)', 5: 'Wald (als Nadel-/Mischwald gerechnet)'};
  // Land-cover class → standard fuel model. Base: surface fire at forecast wind. Unfavourable:
  // gustier, drier, wind direction ±20°, forest with understory and possible crown fire.
  const BASE = {key: 'base', fuels: {1: 1, 2: 1, 3: 5, 4: 8, 5: 9}, shelteredFactor: .2, live: {herb: 90, woody: 100}, drier: 0, gustShare: 0, offsets: [0], crown: null};
  const WORST = {key: 'worst', fuels: {1: 1, 2: 1, 3: 5, 4: 9, 5: 10}, shelteredFactor: .3, live: {herb: 60, woody: 80}, drier: 2, gustShare: .5, offsets: [-20, 0, 20], crown: {models: [10], canopyBaseM: 2, foliarMoisture: 100}};
  const COLORS = ['#8f1232', '#cf3b20', '#ec7d2b', '#f3b941'];
  const COMPASS = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const PLACE_RADIUS = {city: 1500, town: 800, suburb: 500, village: 400, hamlet: 200};
  const SUPPRESSION = {1: 'unter 1,2 m · direkter Angriff an Front und Flanken in der Regel möglich', 2: '1,2–2,4 m · für Handwerkzeug an der Front zu intensiv, Löschfahrzeuge und Wasser nötig', 3: '2,4–3,4 m · Front schwer zu halten, Kronen- und Flugfeuer möglich', 4: 'über 3,4 m · Bekämpfung an der Front kaum wirksam'};
  const tiles = new Map(), coverTiles = new Map();
  let template = null;
  let source = null, result = null, runId = 0, picking = false, redraw = null, attempts = 0;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const compass = degrees => COMPASS[Math.round(((degrees % 360) + 360) % 360 / 22.5) % 16];
  const clock = ms => new Date(ms).toLocaleString('de-DE', {timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}) + ' Uhr';
  const distance = metres => metres >= 1000 ? `${number.format(metres / 1000)} km` : `${Math.round(metres / 10) * 10} m`;
  const status = text => { $('spread-status').textContent = text; };
  const problem = text => Object.assign(new Error(text), {shown: true});

  // ---- data loaders -------------------------------------------------------------------------
  async function fetchWeather(lat, lon) {
    const url = `https://api.open-meteo.com/v1/dwd-icon?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,snow_depth&past_days=3&forecast_days=3&timezone=UTC&wind_speed_unit=kmh`;
    const hourly = await fetch(url, {signal: AbortSignal.timeout(25000)}).then(response => response.ok ? response.json() : null).then(data => data?.hourly).catch(() => null);
    if (!hourly) throw problem('Wetterprognose nicht erreichbar');
    if (!['time', 'temperature_2m', 'relative_humidity_2m', 'precipitation', 'wind_speed_10m', 'wind_direction_10m'].every(key => Array.isArray(hourly[key]))) throw problem('Wetterprognose unvollständig');
    return hourly.time.map((time, k) => ({time: Date.parse(time + ':00Z'), temp: hourly.temperature_2m[k], humidity: hourly.relative_humidity_2m[k], rain: hourly.precipitation[k], wind: hourly.wind_speed_10m[k], windFrom: hourly.wind_direction_10m[k], gust: hourly.wind_gusts_10m?.[k], snow: hourly.snow_depth?.[k]}));
  }
  function customWeather(startMs) {
    const read = (id, low, high) => { const value = Number($(id).value); if (!Number.isFinite(value) || value < low || value > high) throw problem('Eigenes Szenario: Werte prüfen'); return value; };
    const wind = read('spread-wind', 0, 150), entry = {temp: read('spread-temp', -20, 50), humidity: read('spread-humidity', 1, 100), rain: 0, wind, windFrom: read('spread-direction', 0, 360), gust: Math.max(wind, read('spread-gust', 0, 200)), snow: 0};
    const first = Math.floor(startMs / 3600000) * 3600000 - 48 * 3600000;
    return Array.from({length: 64}, (_, k) => ({...entry, time: first + k * 3600000}));
  }
  // One entry per simulated hour (plus one beyond the horizon) for a scenario definition.
  function scenarioHours(series, startMs, horizon, scenario) {
    const moisture = fire.deadMoistureSeries(series), hours = [];
    for (let k = 0; k <= horizon; k++) {
      const index = Math.round((startMs + k * 3600000 + 1800000 - series[0].time) / 3600000), sample = series[index];
      if (!sample || ![sample.wind, sample.windFrom, sample.temp, sample.humidity].every(Number.isFinite)) throw problem('Die Wetterprognose deckt den gewählten Zeitraum nicht ab');
      const gust = Number.isFinite(sample.gust) ? Math.max(sample.gust, sample.wind) : sample.wind, dead = moisture[index];
      hours.push({wind: sample.wind + scenario.gustShare * (gust - sample.wind), windFrom: sample.windFrom, blocked: sample.snow > .01, sample, moisture: {d1: Math.max(3, dead.d1 - scenario.drier), d10: Math.max(4, dead.d10 - scenario.drier), d100: Math.max(5, dead.d100 - scenario.drier), ...scenario.live}});
    }
    return hours;
  }
  // Farthest an unsuppressed head fire could travel in open fuel: sizes the model area.
  function potentialReach(hours, scenario) {
    let total = 0;
    for (const hour of hours.slice(0, -1)) {
      if (hour.blocked) continue;
      let best = 0;
      for (const model of new Set(Object.values(scenario.fuels))) {
        const bed = fire.fuelBed(model, hour.moisture);
        if (!(bed.r0 > 0)) continue;
        let rate = fire.spreadVector(bed, fire.wind20ft(hour.wind) * fire.windAdjustment(bed, scenario.shelteredFactor), 0, 0, 0).ros;
        if (scenario.crown?.models.includes(model) && fire.intensity(bed, rate).kwPerM >= fire.crownThreshold(scenario.crown.canopyBaseM, scenario.crown.foliarMoisture)) rate = Math.max(rate, fire.crownRate(hour.moisture, fire.wind20ft(hour.wind)));
        best = Math.max(best, rate);
      }
      total += best / fire.FT_PER_M * 60;
    }
    return total;
  }
  const tileXY = (lon, lat, zoom) => { const k = 2 ** zoom, r = lat * RAD; return [(lon + 180) / 360 * k, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * k]; };
  async function loadTile(zoom, x, y) {
    const key = `${zoom}/${x}/${y}`;
    if (!tiles.has(key)) tiles.set(key, (async () => {
      const response = await fetch(`https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${key}.png`, {signal: AbortSignal.timeout(20000)});
      if (!response.ok) throw problem('Höhendaten nicht erreichbar');
      const bitmap = await createImageBitmap(await response.blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
      const context = canvas.getContext('2d', {willReadFrequently: true}); context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, 256, 256).data;
    })().catch(error => { tiles.delete(key); throw error; }));
    return tiles.get(key);
  }
  async function loadElevation(grid) {
    const [west, south, east, north] = grid.bounds();
    let zoom = clamp(Math.ceil(Math.log2(156543.03 * Math.cos(grid.lat * RAD) / grid.cell)), 8, 13), range;
    for (;; zoom--) {
      const [x0, y0] = tileXY(west, north, zoom), [x1, y1] = tileXY(east, south, zoom);
      range = [Math.floor(x0), Math.floor(y0), Math.floor(x1), Math.floor(y1)];
      if ((range[2] - range[0] + 1) * (range[3] - range[1] + 1) <= 30 || zoom === 8) break;
    }
    const wanted = [];
    for (let x = range[0]; x <= range[2]; x++) for (let y = range[1]; y <= range[3]; y++) wanted.push([x, y]);
    const loaded = new Map(await Promise.all(wanted.map(async ([x, y]) => [`${x}/${y}`, await loadTile(zoom, x, y)])));
    const elevation = new Float32Array(grid.size);
    for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
      const [lon, lat] = grid.lonLat(i, j), [x, y] = tileXY(lon, lat, zoom), tx = Math.floor(x), ty = Math.floor(y), data = loaded.get(`${tx}/${ty}`);
      const offset = (Math.min(255, Math.floor((y - ty) * 256)) * 256 + Math.min(255, Math.floor((x - tx) * 256))) * 4;
      elevation[j * grid.nx + i] = data[offset] * 256 + data[offset + 1] + data[offset + 2] / 256 - 32768;
    }
    return elevation;
  }
  // OpenFreeMap publishes dated tile sets; its TileJSON names the current one.
  async function coverTemplate() {
    if (!template) template = (async () => {
      const response = await fetch('https://tiles.openfreemap.org/planet', {signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw problem('Landbedeckung nicht erreichbar');
      const url = (await response.json()).tiles?.[0];
      if (typeof url !== 'string' || !url.startsWith('https://tiles.openfreemap.org/')) throw problem('Landbedeckung nicht erreichbar');
      return url;
    })().catch(error => { template = null; throw error; });
    return template;
  }
  // Mapped land cover and named places for the grid, from cached OpenStreetMap vector tiles.
  async function loadCover(grid) {
    const range = landcover.tileRange(grid.bounds()), url = await coverTemplate(), wanted = [];
    for (let x = range.x0; x <= range.x1; x++) for (let y = range.y0; y <= range.y1; y++) wanted.push([x, y]);
    const parts = await Promise.all(wanted.map(([x, y]) => {
      const key = `${range.zoom}/${x}/${y}`;
      if (!coverTiles.has(key)) coverTiles.set(key, (async () => {
        const response = await fetch(url.replace('{z}', range.zoom).replace('{x}', x).replace('{y}', y), {signal: AbortSignal.timeout(20000)});
        if (response.status === 204 || response.status === 404) return {areas: [], places: []};
        if (!response.ok) throw problem('Landbedeckung nicht erreichbar');
        return landcover.tileCover(new Uint8Array(await response.arrayBuffer()), range.zoom, x, y);
      })().catch(error => { coverTiles.delete(key); throw error; }));
      return coverTiles.get(key);
    }));
    return {areas: parts.flatMap(part => part.areas).sort((a, b) => a.rank - b.rank), places: parts.flatMap(part => part.places)};
  }

  // ---- model run ----------------------------------------------------------------------------
  function ignitionCells(grid, origin) {
    if (origin.geometry) {
      const mask = new Uint8Array(grid.size), polygons = origin.geometry.type === 'Polygon' ? [origin.geometry.coordinates] : origin.geometry.coordinates;
      for (const rings of polygons) spread.rasterize(grid, mask, rings, 1);
      const cells = []; for (let k = 0; k < mask.length; k++) if (mask[k]) cells.push(k);
      if (cells.length) return cells;
    }
    return spread.cellsInCircle(grid, origin.lon, origin.lat, origin.radiusM || 0);
  }
  // Arable land carries fuel only while crops are ripe or stubble remains (June to September).
  function cropsBurn(settings, startMs) {
    if (settings.crops !== 'auto') return settings.crops === 'yes';
    const month = Number(new Date(startMs).toLocaleString('en-US', {timeZone: 'Europe/Berlin', month: 'numeric'}));
    return month >= 6 && month <= 9;
  }
  async function scenarioPass(context, scenario, half) {
    const {origin, settings, notes} = context, grid = spread.createGrid(origin.lat, origin.lon, half, clamp(2 * half / 200, 15, 100));
    const classes = new Uint8Array(grid.size).fill(settings.fuel === 'auto' ? 1 : Number(settings.fuel));
    let places = [], land = {};
    if (settings.fuel === 'auto') {
      // The tiles carry no leaf type, so mapped forest takes the forest type chosen in the panel.
      try { const cover = await loadCover(grid); for (const area of cover.areas) spread.rasterize(grid, classes, area.lines, area.cover === 5 ? context.forest : area.cover); places = cover.places; }
      catch { classes.fill(context.forest); notes.cover = 'Landbedeckung nicht verfügbar · durchgehend Wald angenommen, Gewässer und Ortslagen fehlen'; }
    }
    try { land = spread.terrain(grid, await loadElevation(grid)); }
    catch { notes.terrain = 'Höhendaten nicht verfügbar · ebenes Gelände angenommen'; }
    const fuels = {...scenario.fuels, 2: context.crops ? scenario.fuels[2] : 0}, fuel = Uint8Array.from(classes, value => fuels[value] || 0), parts = [];
    for (const offset of scenario.offsets) {
      parts.push(spread.simulate({grid, fuel, ...land, ignition: ignitionCells(grid, origin), hours: context.hours[scenario.key], horizonMin: context.horizonMin, shelteredFactor: scenario.shelteredFactor, windOffsetDeg: offset, crown: scenario.crown}));
      await new Promise(resolve => setTimeout(resolve)); // keep the page responsive between runs
    }
    const centre = parts[Math.floor(parts.length / 2)];
    return {grid, classes, half, places, arrival: spread.envelope(parts.map(part => part.arrival)), start: centre.start, burnableIgnition: centre.burnableIgnition, maxFlameM: Math.max(...parts.map(part => part.maxFlameM)), crownFire: parts.some(part => part.crownFire), reachedEdge: parts.some(part => part.reachedEdge)};
  }
  // Each scenario gets its own grid: a slow surface fire is resolved finely, a fast run widely.
  async function scenarioRun(context, scenario) {
    const radius = context.origin.radiusM || context.origin.extentM || 0;
    let pass = await scenarioPass(context, scenario, clamp(1.25 * potentialReach(context.hours[scenario.key], scenario) + radius + 300, 1500, 10000));
    const reach = spread.summary(pass.grid, pass.arrival, context.horizonMin, context.origin.lon, context.origin.lat).reachM;
    if (reach + radius < .35 * pass.half && pass.half > 1000) {
      const finer = await scenarioPass(context, scenario, clamp(2 * reach + radius + 400, 1000, pass.half));
      if (!finer.reachedEdge) pass = finer;
    }
    return pass;
  }
  async function compute(origin, settings, id) {
    const notes = {}, startMs = origin.startMs, horizonMin = settings.horizon * 60;
    status(settings.weather === 'custom' ? 'Eigenes Wetterszenario wird vorbereitet …' : 'Wetterprognose wird geladen …');
    const series = settings.weather === 'custom' ? customWeather(startMs) : await fetchWeather(origin.lat, origin.lon);
    const hours = {base: scenarioHours(series, startMs, settings.horizon, BASE), worst: scenarioHours(series, startMs, settings.horizon, WORST)};
    if (id !== runId) return null;
    status('Landbedeckung und Gelände werden geladen, Ausbreitung wird berechnet …');
    const context = {origin, settings, notes, hours, horizonMin, crops: cropsBurn(settings, startMs), forest: Number(settings.forest)};
    if (settings.fuel !== 'auto') notes.cover = `Einheitlicher Brennstoff: ${COVER[settings.fuel]} · Gewässer und Ortslagen nicht berücksichtigt`;
    const runs = {base: await scenarioRun(context, BASE), worst: await scenarioRun(context, WORST)};
    if (id !== runId) return null;
    if (settings.fuel === 'auto' && !notes.cover && !context.crops) notes.crops = settings.crops === 'auto' ? 'Acker gilt von Oktober bis Mai als nicht brennbar (grün oder kahl). Unter „Acker“ umstellbar.' : 'Acker als nicht brennbar angenommen.';
    const levels = settings.horizon === 3 ? [1, 2, 3] : settings.horizon === 6 ? [1, 3, 6] : [1, 3, 6, 12];
    const describe = (run, minutes) => ({...spread.summary(run.grid, run.arrival, minutes, origin.lon, origin.lat), polygons: spread.isochrone(run.grid, run.arrival, minutes)});
    const thresholds = levels.map((value, index) => ({hours: value, color: COLORS[Math.round(index * (COLORS.length - 1) / (levels.length - 1))], base: describe(runs.base, value * 60), worst: describe(runs.worst, value * 60)}));
    const elapsed = (Date.now() - startMs) / 60000, shares = {}, seen = new Set();
    let reached = 0;
    for (let k = 0; k < runs.worst.classes.length; k++) if (runs.worst.arrival[k] <= horizonMin && runs.worst.classes[k]) { shares[runs.worst.classes[k]] = (shares[runs.worst.classes[k]] || 0) + 1; reached++; }
    const places = runs.worst.places.filter(place => { const key = `${place.name}|${place.lon.toFixed(3)}|${place.lat.toFixed(3)}`; if (seen.has(key)) return false; seen.add(key); return true; }).map(place => {
      const near = run => spread.earliestNear(run.grid, run.arrival, place.lon, place.lat, PLACE_RADIUS[place.kind] || 300);
      const dx = (place.lon - origin.lon) * Math.cos(origin.lat * RAD) * 111195, dy = (place.lat - origin.lat) * 111195;
      return {...place, worst: near(runs.worst), base: near(runs.base), distanceM: Math.hypot(dx, dy), bearing: (Math.atan2(dx, dy) / RAD + 360) % 360};
    }).filter(place => place.worst <= horizonMin).sort((a, b) => a.worst - b.worst).slice(0, 12);
    const startArea = run => spread.summary(run.grid, run.arrival, 0, origin.lon, origin.lat).areaHa;
    return {origin, settings, startMs, horizonMin, thresholds, runs, notes, places, hours, startAreaHa: startArea(runs.base), startWorstHa: startArea(runs.worst),
      now: elapsed > 15 && elapsed < horizonMin ? {minutes: elapsed, polygons: spread.isochrone(runs.base.grid, runs.base.arrival, elapsed)} : null,
      shares: Object.entries(shares).map(([kind, count]) => [COVER[kind], count / reached]).filter(item => item[1] >= .005).sort((a, b) => b[1] - a[1])};
  }

  // ---- map ----------------------------------------------------------------------------------
  const collection = features => ({type: 'FeatureCollection', features});
  const multi = (polygons, properties) => ({type: 'Feature', geometry: {type: 'MultiPolygon', coordinates: polygons}, properties});
  function mapData() {
    const empty = collection([]);
    if (!result || !$('show-spread').checked) return {base: empty, worst: empty, now: empty, origin: source ? originFeature() : empty};
    const outer = [...result.thresholds].reverse();
    return {
      base: collection(outer.filter(t => t.base.polygons.length).map(t => multi(t.base.polygons, {color: t.color, label: `+${t.hours} Std. Basis`}))),
      worst: collection(outer.filter(t => t.worst.polygons.length).map((t, index) => multi(t.worst.polygons, {color: t.color, label: `+${t.hours} Std. ungünstig`, outer: index === 0}))),
      now: collection(result.now?.polygons.length ? [multi(result.now.polygons, {label: 'jetzt · Modell'})] : []),
      origin: originFeature()
    };
  }
  function originFeature() {
    return collection(source ? [source.geometry ? {type: 'Feature', geometry: source.geometry, properties: {}} : {type: 'Feature', geometry: {type: 'Point', coordinates: [source.lon, source.lat]}, properties: {}}] : []);
  }
  function drawMap() {
    if (typeof map === 'undefined' || !map) return;
    clearTimeout(redraw);
    const data = mapData();
    // Existing sources take new data at any time; adding sources fails while a style is still
    // loading (for example right after a basemap switch), so that case is retried.
    try {
      for (const [id, value] of [['spread-base', data.base], ['spread-worst', data.worst], ['spread-now', data.now], ['spread-origin', data.origin]]) {
        if (map.getSource(id)) map.getSource(id).setData(value); else map.addSource(id, {type: 'geojson', data: value});
      }
      addLayers(); attempts = 0;
    } catch { if (++attempts < 60) redraw = setTimeout(drawMap, 300); }
  }
  function addLayers() {
    const font = ['Noto Sans Regular'], halo = {'text-halo-color': '#ffffff', 'text-halo-width': 1.6};
    const layers = [
      {id: 'spread-worst-fill', type: 'fill', source: 'spread-worst', filter: ['==', ['get', 'outer'], true], paint: {'fill-color': '#f3b941', 'fill-opacity': .1}},
      {id: 'spread-fill', type: 'fill', source: 'spread-base', paint: {'fill-color': ['get', 'color'], 'fill-opacity': .28}},
      {id: 'spread-line', type: 'line', source: 'spread-base', paint: {'line-color': ['get', 'color'], 'line-width': 2.5}},
      {id: 'spread-worst-casing', type: 'line', source: 'spread-worst', paint: {'line-color': '#ffffff', 'line-width': 4, 'line-opacity': .75}},
      {id: 'spread-worst-line', type: 'line', source: 'spread-worst', paint: {'line-color': ['get', 'color'], 'line-width': 2, 'line-dasharray': [2, 2]}},
      {id: 'spread-now-line', type: 'line', source: 'spread-now', paint: {'line-color': '#1d5fbf', 'line-width': 3}},
      {id: 'spread-label', type: 'symbol', source: 'spread-base', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 11, 'symbol-spacing': 320}, paint: {'text-color': '#5c1020', ...halo}},
      {id: 'spread-worst-label', type: 'symbol', source: 'spread-worst', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 10, 'symbol-spacing': 380}, paint: {'text-color': '#3b3b3b', ...halo}},
      {id: 'spread-now-label', type: 'symbol', source: 'spread-now', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 11, 'symbol-spacing': 300}, paint: {'text-color': '#1d5fbf', ...halo}},
      {id: 'spread-origin-area', type: 'line', source: 'spread-origin', filter: ['!=', ['geometry-type'], 'Point'], paint: {'line-color': '#111111', 'line-width': 2}},
      {id: 'spread-origin-point', type: 'circle', source: 'spread-origin', filter: ['==', ['geometry-type'], 'Point'], paint: {'circle-radius': 6, 'circle-color': '#111111', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2}}
    ];
    // Keep satellite detections clickable above the model layers.
    const before = map.getLayer('zone-fill') ? 'zone-fill' : undefined;
    for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer, before);
  }
  function legend() {
    const box = $('spread-legend'); box.replaceChildren();
    box.hidden = !result || !$('show-spread').checked;
    if (box.hidden) return;
    box.append(element('strong', '', 'Ausbreitungsmodell'));
    for (const threshold of result.thresholds) { const item = element('span', 'spread-key'), swatch = element('i', 'spread-swatch'); swatch.style.background = threshold.color; item.append(swatch, `+${threshold.hours} Std.`); box.append(item); }
    const dashed = element('span', 'spread-key'); dashed.append(element('i', 'spread-dash'), 'ungünstig'); box.append(dashed, element('span', 'spread-key', 'keine Beobachtung'));
  }

  // ---- panel --------------------------------------------------------------------------------
  function describeSource() {
    if (!source) { $('spread-source').textContent = 'Kein Startpunkt gewählt. Zündpunkt auf der Karte setzen oder einen Wärmehinweis bzw. eine geprüfte Fläche anklicken.'; return; }
    $('spread-source').textContent = `Start: ${source.label} · ${source.lat.toFixed(4)}, ${source.lon.toFixed(4)} · Rechnung ab ${clock(source.startMs)}${source.note ? ' · ' + source.note : ''}`;
  }
  function row(cells, tag = 'td') { const tr = document.createElement('tr'); for (const cell of cells) tr.append(element(tag, '', cell)); return tr; }
  function reachText(item) { return item.areaHa > 0 && item.bearingDeg != null ? `${number.format(item.areaHa)} ha · bis ${distance(item.reachM)} nach ${compass(item.bearingDeg)}` : `${number.format(item.areaHa)} ha`; }
  function renderResult() {
    const panel = $('spread-result'); panel.replaceChildren();
    panel.hidden = !result;
    $('spread-clear').disabled = !result && !source;
    $('spread-export').disabled = !result;
    legend();
    if (!result) return;
    const {runs, thresholds, hours, notes, settings} = result, first = hours.base[0], worstFirst = hours.worst[0], sample = first.sample;
    const last = thresholds.at(-1), grew = last.worst.areaHa > result.startWorstHa + runs.worst.grid.cell ** 2 / 20000;
    const wide = Boolean(result.origin.radiusM || result.origin.geometry), headline = element('p', 'spread-headline');
    if (!runs.worst.burnableIgnition) headline.textContent = 'Der Startpunkt liegt auf nicht brennbarer Fläche (Gewässer, Bebauung, Abbaufläche oder Acker außerhalb der Saison). Keine Ausbreitung berechnet.';
    else if (!grew) headline.textContent = `Unter diesen Bedingungen breitet sich das Modellfeuer nicht aus (Feinbrennstoff-Feuchte ${number.format(first.moisture.d1)} %${first.blocked ? ', Schneedecke' : ''}). Das ist keine Entwarnung für einen realen Brand.`;
    else headline.textContent = `Ohne Brandbekämpfung könnte das Feuer nach ${last.hours} Std. zwischen ${number.format(last.base.areaHa)} ha (Bodenfeuer bei Prognosewind) und ${number.format(last.worst.areaHa)} ha (ungünstiges Szenario) erfassen${last.worst.bearingDeg != null ? ` · Hauptrichtung ${compass(last.worst.bearingDeg)}` : ''}.${wide ? ` Darin enthalten: ${number.format(result.startAreaHa)} ha ${result.origin.geometry ? 'Startfläche' : 'Startannahme'}.` : ''}`;
    panel.append(headline);
    const table = element('table', 'spread-table'), head = document.createElement('thead'), body = document.createElement('tbody');
    head.append(row(['Zeit nach Start', 'Basis · Bodenfeuer', 'Ungünstig'], 'th'));
    if (wide) body.append(row([`Start · ${clock(result.startMs)}`, `${number.format(result.startAreaHa)} ha · ${result.origin.geometry ? 'geprüfte Fläche' : 'Sensorumfeld als Startannahme, kein gemessener Brand'}`, 'wie Basis']));
    for (const threshold of thresholds) body.append(row([`+${threshold.hours} Std. · ${clock(result.startMs + threshold.hours * 3600000)}`, reachText(threshold.base), reachText(threshold.worst)]));
    table.append(head, body); panel.append(table);
    if (runs.worst.crownFire) panel.append(element('p', 'spread-warning', 'Im ungünstigen Szenario entsteht Kronenfeuer. Das Basisszenario rechnet nur Bodenfeuer und unterschätzt die Ausbreitung im Nadelwald, sobald Kronen brennen.'));
    if (result.now) panel.append(element('p', 'spread-note', `Seit dem Start sind ${number.format(result.now.minutes / 60)} Std. vergangen. Die blaue Linie zeigt den Modellstand des Basisszenarios für jetzt – keine Beobachtung.`));
    const facts = element('dl', 'spread-facts'), fact = (label, value) => { facts.append(element('dt', '', label), element('dd', '', value)); };
    if (runs.base.start) {
      const start = runs.base.start;
      fact('Front zu Beginn (Basis)', `${number.format(start.rosMPerMin)} m/min nach ${compass(start.directionDeg)} · Brennstoffmodell „${fire.FUEL_MODELS[start.fuelModel].name}“`);
      fact('Flammenlänge an der Front', `bis ${number.format(Math.max(runs.base.maxFlameM, .1))} m Basis · bis ${number.format(Math.max(runs.worst.maxFlameM, .1))} m ungünstig${runs.worst.crownFire ? ' (Bodenfeuer-Anteil)' : ''}`);
      const calm = fire.suppressionClass(runs.base.maxFlameM), severe = runs.worst.crownFire ? 4 : fire.suppressionClass(runs.worst.maxFlameM);
      fact('Bekämpfbarkeit (US-Richtwerte)', calm === severe ? `Flammenlänge ${SUPPRESSION[calm]}` : `Basis: Flammenlänge ${SUPPRESSION[calm]}. Ungünstig: ${SUPPRESSION[severe]}`);
    }
    fact(settings.weather === 'custom' ? 'Eigenes Wetterszenario' : 'Wetter zu Beginn (DWD ICON)', `Wind ${number.format(sample.wind)} km/h aus ${compass(sample.windFrom)}${Number.isFinite(sample.gust) ? `, Böen ${number.format(sample.gust)} km/h` : ''} · ${number.format(sample.temp)} °C · ${number.format(sample.humidity)} % Luftfeuchte`);
    fact('Feinbrennstoff-Feuchte (berechnet)', `${number.format(first.moisture.d1)} % Basis · ${number.format(worstFirst.moisture.d1)} % ungünstig · ungünstiger Wind ${number.format(worstFirst.wind)} km/h, Richtung ±20°`);
    if (result.shares.length) fact('Landbedeckung im ungünstigen Gebiet', result.shares.map(([name, share]) => `${name} ${Math.round(share * 100)} %`).join(' · '));
    fact('Rechengitter', `Basis ${runs.base.grid.cell.toFixed(0)} m Zellen auf ${number.format(runs.base.grid.nx * runs.base.grid.cell / 1000)} km · ungünstig ${runs.worst.grid.cell.toFixed(0)} m auf ${number.format(runs.worst.grid.nx * runs.worst.grid.cell / 1000)} km${notes.terrain ? ' · ' + notes.terrain : ''}`);
    panel.append(facts);
    for (const text of [notes.cover, notes.crops, runs.worst.reachedEdge ? 'Das Feuer erreicht im ungünstigen Szenario den Rand des Rechengebiets (höchstens 20 km Kantenlänge). Die äußeren Linien sind dort abgeschnitten.' : null].filter(Boolean)) panel.append(element('p', 'spread-warning', text));
    if (result.places.length) {
      panel.append(element('h3', '', 'Orte im modellierten Ausbreitungsgebiet'));
      const list = element('ul', 'spread-places');
      for (const place of result.places) list.append(element('li', '', `${place.name} · ${distance(place.distanceM)} ${compass(place.bearing)} · frühestens nach ${number.format(place.worst / 60)} Std. (ungünstig)${place.base <= result.horizonMin ? `, ${number.format(place.base / 60)} Std. (Basis)` : ''}`));
      panel.append(list, element('p', 'spread-note', 'Ortsmittelpunkte aus OpenStreetMap; bebaute Flächen selbst gelten im Modell als nicht brennbar. Zeiten ohne Flugfeuer und ohne Brandbekämpfung.'));
    } else if (settings.fuel === 'auto' && !notes.cover) panel.append(element('p', 'spread-note', 'Kein kartierter Ort im modellierten Ausbreitungsgebiet.'));
  }
  async function run() {
    if (!source) return;
    if (source.live) { source.startMs = Date.now(); describeSource(); }
    const id = ++runId, settings = {horizon: Number($('spread-horizon').value), fuel: $('spread-fuel').value, weather: $('spread-weather').value, crops: $('spread-crops').value, forest: $('spread-forest').value};
    $('spread-run').disabled = true; result = null; renderResult(); drawMap();
    try {
      const outcome = await compute({...source}, settings, id);
      if (id !== runId || !outcome) return;
      result = outcome; status(`Modellrechnung vom ${clock(Date.now())}. Zeigt eine mögliche Ausbreitung ohne Brandbekämpfung, keine beobachtete Feuerfront.`);
      renderResult(); drawMap();
      const grid = result.runs.worst.grid, [west, south, east, north] = grid.bounds(), far = result.thresholds.at(-1).worst.reachM + (source.radiusM || source.extentM || 0) + 400, share = Math.min(1, far / (grid.nx * grid.cell / 2));
      const pad = (a, b) => [(a + b) / 2 - (b - a) / 2 * share, (a + b) / 2 + (b - a) / 2 * share], [w, e] = pad(west, east), [s, n] = pad(south, north);
      map?.fitBounds([[w, s], [e, n]], {padding: 40, duration: reducedMotion ? 0 : 700, maxZoom: 15});
    } catch (error) {
      if (id === runId) status(`Berechnung nicht möglich: ${error.shown ? error.message : 'unerwarteter Fehler bei Daten oder Berechnung'}.`);
    } finally { if (id === runId) $('spread-run').disabled = !source; }
  }
  function setSource(next, start) {
    source = next; result = null; runId++;
    describeSource(); renderResult(); drawMap(); status('');
    $('spread-run').disabled = false; $('spread-clear').disabled = false;
    if (start) { $('spread').scrollIntoView({behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest'}); run(); }
  }
  // Observations older than a day cannot anchor a forecast; the run then starts now.
  function startTime(observed) {
    const time = Date.parse(observed), now = Date.now();
    return Number.isFinite(time) && now - time < 24 * 3600000 && time <= now ? {startMs: time} : {startMs: now, note: Number.isFinite(time) ? 'Beobachtung älter als 24 Std., Rechnung startet jetzt' : undefined};
  }
  function offerObservation(container, observation) {
    const button = element('button', 'spread-offer', 'Ausbreitung von hier modellieren'); button.type = 'button';
    button.onclick = () => {
      const dimensions = [observation.scan_km, observation.track_km].map(Number), supplied = dimensions.every(v => Number.isFinite(v) && v > 0 && v <= 10);
      const radiusM = supplied ? Math.hypot(...dimensions) * 500 : String(observation.sensor).toUpperCase().includes('VIIRS') ? 375 : 1000;
      const observed = observation.acquired_at || String(observation.detected_at).replace(' UTC', 'Z').replace(' ', 'T');
      setSource({lat: Number(observation.latitude), lon: Number(observation.longitude), radiusM, label: `Wärmehinweis ${observation.satellite || ''} (Sensorumfeld ${Math.round(radiusM)} m, ungeprüft)`, ...startTime(observed)}, true);
    };
    container.append(button);
  }
  function offerPerimeter(container, perimeter, incident) {
    const button = element('button', 'spread-offer', 'Ausbreitung ab dieser Fläche modellieren'); button.type = 'button';
    button.onclick = () => {
      const ring = perimeter.geometry.type === 'Polygon' ? perimeter.geometry.coordinates[0] : perimeter.geometry.coordinates[0][0];
      const lons = ring.map(point => point[0]), lats = ring.map(point => point[1]);
      const lat = (Math.min(...lats) + Math.max(...lats)) / 2, lon = (Math.min(...lons) + Math.max(...lons)) / 2;
      const extentM = Math.hypot((Math.max(...lons) - lon) * Math.cos(lat * RAD), Math.max(...lats) - lat) * 111195;
      setSource({lat, lon, extentM, geometry: perimeter.geometry, label: `geprüfte Fläche „${incident?.title || 'Ereignis'}“`, ...startTime(perimeter.acquired_at)}, true);
    };
    container.append(button);
  }
  $('spread-pick').onclick = () => {
    if (typeof map === 'undefined' || !map) { status('Die Karte ist nicht verfügbar.'); return; }
    picking = !picking;
    $('spread-pick').textContent = picking ? 'Jetzt in die Karte klicken … (Abbrechen)' : 'Zündpunkt auf Karte setzen';
    map.getCanvas().style.cursor = picking ? 'crosshair' : '';
    if (picking) $('map').scrollIntoView({behavior: reducedMotion ? 'auto' : 'smooth', block: 'center'});
  };
  if (typeof map !== 'undefined' && map) {
    map.on('click', event => {
      if (!picking) return;
      picking = false; $('spread-pick').textContent = 'Zündpunkt auf Karte setzen'; map.getCanvas().style.cursor = '';
      setSource({lat: event.lngLat.lat, lon: event.lngLat.lng, radiusM: 0, live: true, label: 'angenommener Zündpunkt', startMs: Date.now()}, false);
      status('Zündpunkt gesetzt. „Berechnen“ startet die Modellrechnung.');
    });
    // A basemap or terrain switch replaces the style and drops the model layers: put them back.
    for (const event of ['styledata', 'idle']) map.on(event, () => { if (!map.getSource('spread-base') && (source || result)) drawMap(); });
  }
  $('spread-run').onclick = run;
  $('spread-clear').onclick = () => { source = null; result = null; runId++; describeSource(); renderResult(); drawMap(); status(''); $('spread-run').disabled = true; $('spread-clear').disabled = true; };
  $('show-spread').onchange = () => { drawMap(); legend(); };
  $('spread-weather').onchange = () => { $('spread-custom').hidden = $('spread-weather').value !== 'custom'; };
  $('spread-export').onclick = () => {
    if (!result) return;
    const shared = {model: 'Ignis Ausbreitungsmodell (Rothermel-Bodenfeuer, Minimum-Travel-Time)', validated: false, unsuppressed: true, start: new Date(result.startMs).toISOString(), origin: result.origin.label, weather: result.settings.weather === 'custom' ? 'custom scenario' : 'DWD ICON via Open-Meteo', computed_at: new Date().toISOString()};
    const features = result.thresholds.flatMap(threshold => ['base', 'worst'].filter(key => threshold[key].polygons.length).map(key => multi(threshold[key].polygons, {...shared, scenario: key === 'base' ? 'Basis (Bodenfeuer, Prognosewind)' : 'ungünstig', hours_after_start: threshold.hours, area_ha: Math.round(threshold[key].areaHa * 10) / 10, reach_m: Math.round(threshold[key].reachM)})));
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([JSON.stringify(collection(features), null, 2)], {type: 'application/geo+json'}));
    link.download = 'ignis-ausbreitungsmodell.geojson'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  describeSource();
  window.IgnisForecast = {offerObservation, offerPerimeter};
})();
