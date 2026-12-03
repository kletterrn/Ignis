/* Spread-model panel: loads forecast weather, terrain and land cover on request and draws
   modelled isochrones. Everything shown here is a model scenario, never an observed fire front. */
(function() {
  'use strict';
  const fire = window.IgnisFireModel, spread = window.IgnisSpread, landcover = window.IgnisLandCover, RAD = Math.PI / 180;
  const COVER = {1: 'Grünland', 2: 'Acker', 3: 'Heide / Gebüsch', 4: 'Wald (als Laubwald gerechnet)', 5: 'Wald (als Nadel-/Mischwald gerechnet)', 6: 'Moor / Feuchtgebiet (als hohes Gras gerechnet)'};
  // Scenario definitions and the run procedure live in static/scenarios.js, shared with the hindcast harness.
  const scenarios = window.IgnisScenarios, {BASE, WORST} = scenarios, vegetation = window.IgnisVegetation;
  const COMPASS = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const PLACE_RADIUS = {city: 1500, town: 800, suburb: 500, village: 400, hamlet: 200};
  const SUPPRESSION = {1: 'unter 1,2 m · direkter Angriff an Front und Flanken in der Regel möglich', 2: '1,2–2,4 m · für Handwerkzeug an der Front zu intensiv, Löschfahrzeuge und Wasser nötig', 3: '2,4–3,4 m · Front schwer zu halten, Kronen- und Flugfeuer möglich', 4: 'über 3,4 m · Bekämpfung an der Front kaum wirksam'};
  // Operations view: the active edge by attack class (flame length, US guide values). The colours
  // run from pale to dark, so the order also reads without colour vision; the unfavourable
  // scenario is a plain amber edge over a light wash.
  const ATTACK = {1: 'Flammen unter 1,2 m', 2: 'Flammen 1,2–2,4 m', 3: 'Flammen 2,4–3,4 m', 4: 'Flammen über 3,4 m oder Kronenfeuer'};
  const ATTACK_KEY = {1: 'unter 1,2 m', 2: '1,2–2,4 m', 3: '2,4–3,4 m', 4: 'über 3,4 m / Krone'};
  const ATTACK_COLOUR = {1: '#ffe65c', 2: '#ff9628', 3: '#e23428', 4: '#961c96'};
  const OPS = {
    base: {classes: [[255, 230, 92, .96], [255, 230, 92, .96], [255, 150, 40, .96], [226, 52, 40, .96], [150, 28, 150, .96]], burned: [38, 32, 30, .46], casing: [20, 20, 20, .65]},
    worst: {classes: [[255, 206, 120, .85]], burned: [244, 162, 44, .12], casing: null}
  };
  const SAMPLES = 72;
  // Fire picture: colour by minutes since the fire arrived, in units of each run's glow time.
  // Base: pale flame front, orange, deep red, then dark translucent char. Unfavourable: a light
  // amber wash with a brighter edge, kept see-through so the base fire reads on top of it.
  // Vertical exaggeration of the terrain in the fire view: a display aid, areas and distances are unaffected.
  const RELIEF = 2;
  const FIRE_SIZE = 384, PALETTE = {
    base: [[-.15, 255, 236, 160, 0], [0, 255, 246, 205, .96], [.22, 255, 205, 70, .96], [.55, 245, 105, 22, .92], [1, 158, 34, 16, .85], [3, 36, 23, 20, .6]],
    worst: [[-.15, 255, 226, 140, 0], [0, 255, 228, 140, .8], [.45, 252, 176, 56, .5], [1, 244, 162, 44, .24], [3, 244, 162, 44, .16]]
  };
  const tiles = new Map(), coverTiles = new Map();
  let template = null;
  let source = null, result = null, runId = 0, picking = false, redraw = null, attempts = 0, at = null, playing = null, busy = false, settle = null, relief = false, orbit = null, marked = '', gliding = null;
  const live = {};
  // Land-cover tile set date and the most detailed tile zoom used in the last run; drawn containment lines.
  let coverDate = null, coverZoom = 0;
  const drawing = {lines: [], current: null, active: false, changed: false};
  // ---- fire picture on the GPU (static/firepicture.js) ---------------------------------------
  // Without WebGL 2 the same picture is painted on the CPU at FIRE_SIZE.
  const GL_SIZE = 1024, firePicture = window.IgnisFirePicture;
  const gpuPicture = () => firePicture ? firePicture.create(GL_SIZE, () => drawMap()) : null;
  // Draws one scenario at one moment; `run` null clears the picture.
  function gpuDraw(picture, run, key, minutes) {
    firePicture.draw(picture, run, {mode: view() === 'ops' ? 'ops' : 'picture', minutes, style: OPS[key], bandM: run ? (key === 'base' ? 1.7 : 1.2) * run.grid.cell : 0, casingM: run ? .45 * run.grid.cell : 0, stops: PALETTE[key], stopsKey: key, colourRamp: spread.colourRamp});
  }
  const fireCanvas = () => {
    const gpu = gpuPicture();
    if (gpu) return gpu;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = FIRE_SIZE;
    const context = canvas.getContext('2d');
    return {canvas, context, image: context.createImageData(FIRE_SIZE, FIRE_SIZE), run: null};
  };
  const pictures = {worst: fireCanvas(), base: fireCanvas()};
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const compass = degrees => COMPASS[Math.round(((degrees % 360) + 360) % 360 / 22.5) % 16];
  const clock = ms => new Date(ms).toLocaleString('de-DE', {timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}) + ' Uhr';
  const hhmm = ms => new Date(ms).toLocaleTimeString('de-DE', {timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit'});
  const span = minutes => { const whole = Math.max(0, Math.round(minutes)); return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`; };
  const view = () => $('spread-view').value;
  const distance = metres => metres >= 1000 ? `${number.format(metres / 1000)} km` : `${Math.round(metres / 10) * 10} m`;
  const status = text => { $('spread-status').textContent = text; };
  const problem = text => Object.assign(new Error(text), {shown: true});

  // ---- data loaders -------------------------------------------------------------------------
  async function fetchWeather(lat, lon) {
    const url = `https://api.open-meteo.com/v1/dwd-icon?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,snow_depth&past_days=3&forecast_days=3&timezone=UTC&wind_speed_unit=kmh`;
    const hourly = await fetch(url, {signal: AbortSignal.timeout(25000)}).then(response => response.ok ? response.json() : null).then(data => data?.hourly).catch(() => null);
    window.IgnisHealth?.report('weather', Boolean(hourly));
    if (!hourly) throw problem('Wetterprognose nicht erreichbar');
    if (!['time', 'temperature_2m', 'relative_humidity_2m', 'precipitation', 'wind_speed_10m', 'wind_direction_10m'].every(key => Array.isArray(hourly[key]))) throw problem('Wetterprognose unvollständig');
    return hourly.time.map((time, k) => ({time: Date.parse(time + ':00Z'), temp: hourly.temperature_2m[k], humidity: hourly.relative_humidity_2m[k], rain: hourly.precipitation[k], wind: hourly.wind_speed_10m[k], windFrom: hourly.wind_direction_10m[k], gust: hourly.wind_gusts_10m?.[k], snow: hourly.snow_depth?.[k]}));
  }
  // Official DWD warnings in force at the start point (open GeoServer of the Deutscher Wetterdienst).
  async function fetchWarnings(lat, lon) {
    const url = `https://maps.dwd.de/geoserver/dwd/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=dwd:Warnungen_Gemeinden&outputFormat=application/json&propertyName=EVENT,HEADLINE,ONSET,EFFECTIVE,EXPIRES,SEVERITY,EC_GROUP,PARAMETERNAME,PARAMETERVALUE&CQL_FILTER=${encodeURIComponent(`INTERSECTS(THE_GEOM,POINT(${lat.toFixed(5)} ${lon.toFixed(5)}))`)}`;
    const data = await fetch(url, {signal: AbortSignal.timeout(15000)}).then(response => response.ok ? response.json() : null).catch(() => null);
    window.IgnisHealth?.report('warnings', Boolean(data && Array.isArray(data.features)));
    if (!data || !Array.isArray(data.features)) return null;
    return scenarios.readWarnings(data.features);
  }
  function customWeather(startMs) {
    // An empty or out-of-range field is named with its allowed range and marked for assistive technology.
    for (const id of ['spread-wind', 'spread-direction', 'spread-gust', 'spread-temp', 'spread-humidity']) $(id).removeAttribute('aria-invalid');
    const read = (id, low, high) => {
      const raw = String($(id).value).trim().replace(',', '.'), value = raw === '' ? NaN : Number(raw);
      if (!Number.isFinite(value) || value < low || value > high) {
        $(id).setAttribute('aria-invalid', 'true'); $(id).focus();
        throw problem(`Eigenes Szenario: „${$(id).closest('label')?.firstChild?.textContent.trim() || id}“ muss zwischen ${low} und ${high} liegen`);
      }
      return value;
    };
    const wind = read('spread-wind', 0, 150), entry = {temp: read('spread-temp', -20, 50), humidity: read('spread-humidity', 1, 100), rain: 0, wind, windFrom: read('spread-direction', 0, 360), gust: Math.max(wind, read('spread-gust', 0, 200)), snow: 0};
    const first = Math.floor(startMs / 3600000) * 3600000 - 48 * 3600000;
    return Array.from({length: 64}, (_, k) => ({...entry, time: first + k * 3600000}));
  }
  function scenarioHours(series, startMs, horizon, scenario, green) {
    try { return scenarios.scenarioHours(series, startMs, horizon, scenario, green); }
    catch (error) { throw error.code === 'weather_coverage' ? problem('Die Wetterprognose deckt den gewählten Zeitraum nicht ab') : error; }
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
    let loaded;
    try { loaded = new Map(await Promise.all(wanted.map(async ([x, y]) => [`${x}/${y}`, await loadTile(zoom, x, y)]))); window.IgnisHealth?.report('terrain', true); }
    catch (error) { window.IgnisHealth?.report('terrain', false); throw error; }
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
      if (!response.ok) { window.IgnisHealth?.report('cover', false); throw problem('Landbedeckung nicht erreichbar'); }
      const url = (await response.json()).tiles?.[0];
      if (typeof url !== 'string' || !url.startsWith('https://tiles.openfreemap.org/')) throw problem('Landbedeckung nicht erreichbar');
      return url;
    })().catch(error => { template = null; throw error; });
    return template;
  }
  // Forest type per cell from CORINE Land Cover 5 ha (2018, BKG WMS): 4 broadleaf, 5 conifer or mixed, 0 unknown.
  async function loadForestType(grid) {
    const size = clamp(grid.nx, 64, 1024), response = await fetch(landcover.forestTypeUrl(grid, size), {signal: AbortSignal.timeout(20000)}).catch(() => null);
    window.IgnisHealth?.report('forest', response?.ok && (response.headers.get('content-type') || '').startsWith('image/png'));
    if (!response?.ok || !(response.headers.get('content-type') || '').startsWith('image/png')) throw problem('Waldart-Karte nicht erreichbar');
    const bitmap = await createImageBitmap(await response.blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', {willReadFrequently: true}); context.drawImage(bitmap, 0, 0, size, size);
    return landcover.forestTypeGrid(grid, context.getImageData(0, 0, size, size).data, size);
  }
  // Vegetation greenness around the start from NASA GIBS MODIS NDVI tiles (open, CORS allowed, no key):
  // the latest 16-day composite and the monthly composites of the two years before. Null when unavailable;
  // the scenarios then keep their fixed live fuel moisture. Cached per place and composite.
  const greenCache = new Map();
  async function loadVegetation(lon, lat, startMs) {
    const key = `${lon.toFixed(2)}|${lat.toFixed(2)}|${vegetation.currentPeriod(startMs)}`;
    if (!greenCache.has(key)) greenCache.set(key, vegetation.greenness(lon, lat, startMs, async url => {
      const response = await fetch(url, {signal: AbortSignal.timeout(20000)});
      if (response.status === 404 || response.status === 204) return null;
      if (!response.ok) throw problem('Vegetationsdaten nicht erreichbar');
      const bitmap = await createImageBitmap(await response.blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d', {willReadFrequently: true}); context.drawImage(bitmap, 0, 0);
      return {width: bitmap.width, height: bitmap.height, data: context.getImageData(0, 0, bitmap.width, bitmap.height).data};
    }).then(green => { window.IgnisHealth?.report('vegetation', true, `Komposit ${new Date(green.composite + 'T12:00:00Z').toLocaleDateString('de-DE')}–${new Date(green.compositeEnd + 'T12:00:00Z').toLocaleDateString('de-DE')}`); return green; })
      .catch(() => { greenCache.delete(key); window.IgnisHealth?.report('vegetation', false); return null; }));
    return greenCache.get(key);
  }
  // Mapped land cover, named places, main traffic routes and barriers for the grid, from cached OpenStreetMap vector tiles.
  async function loadCover(grid) {
    const range = landcover.tileRange(grid.bounds()), url = await coverTemplate(), wanted = [];
    coverDate = landcover.tileSetDate(url);
    coverZoom = Math.max(coverZoom, range.zoom);
    for (let x = range.x0; x <= range.x1; x++) for (let y = range.y0; y <= range.y1; y++) wanted.push([x, y]);
    const parts = await Promise.all(wanted.map(([x, y]) => {
      const key = `${range.zoom}/${x}/${y}`;
      if (!coverTiles.has(key)) coverTiles.set(key, (async () => {
        const response = await fetch(url.replace('{z}', range.zoom).replace('{x}', x).replace('{y}', y), {signal: AbortSignal.timeout(20000)});
        if (response.status === 204 || response.status === 404) return {areas: [], places: [], routes: [], barriers: []};
        if (!response.ok) throw problem('Landbedeckung nicht erreichbar');
        return landcover.tileCover(new Uint8Array(await response.arrayBuffer()), range.zoom, x, y);
      })().catch(error => { coverTiles.delete(key); throw error; }));
      return coverTiles.get(key);
    }));
    window.IgnisHealth?.report('cover', true, coverDate ? 'Kartenstand ' + new Date(coverDate + 'T12:00:00Z').toLocaleDateString('de-DE') : '');
    return {areas: parts.flatMap(part => part.areas).sort((a, b) => a.rank - b.rank), places: parts.flatMap(part => part.places), routes: parts.flatMap(part => part.routes), barriers: parts.flatMap(part => part.barriers)};
  }

  // ---- model run ----------------------------------------------------------------------------
  const NOTES = {cover: 'Landbedeckung nicht verfügbar · durchgehend Wald angenommen, Gewässer, Ortslagen, Straßen und Bahnlinien fehlen', terrain: 'Höhendaten nicht verfügbar · ebenes Gelände angenommen', forest: 'Waldart-Karte (CORINE, BKG) nicht erreichbar · Wald überall als Nadel-/Mischwald gerechnet'};
  const scenarioRun = (context, scenario) => scenarios.scenarioRun(context, scenario);
  // Main roads and railways the modelled fire reaches: earliest time per scenario and where it first
  // touches them in the unfavourable scenario. Roads do not stop the model fire.
  function routeHits(runs, horizonMin) {
    const groups = new Map();
    for (const route of runs.worst.routes) {
      const key = route.kind + '|' + route.name;
      if (!groups.has(key)) groups.set(key, {name: route.name, kind: route.kind, lines: []});
      groups.get(key).lines.push(...route.lines);
    }
    return [...groups.values()].map(group => {
      const worst = spread.earliestAlong(runs.worst.grid, runs.worst.arrival, group.lines), base = spread.earliestAlong(runs.base.grid, runs.base.arrival, group.lines);
      return {name: group.name, kind: group.kind, worst: worst.minutes, base: base.minutes, lon: worst.where?.[0], lat: worst.where?.[1]};
    }).filter(route => route.worst > 0 && route.worst <= horizonMin).sort((a, b) => a.worst - b.worst).slice(0, 8);
  }
  // Key moments of the run for a briefing: wind changes, when the front outgrows an attack method,
  // and arrivals at places and routes. Sorted by model time.
  function keyEvents(outcome) {
    const {hours, runs, places, routes, horizonMin} = outcome, events = [], add = (minutes, kind, text, brief) => { if (minutes <= horizonMin) events.push({minutes, kind, text, brief: brief || text}); };
    let reference = hours.base[0].sample;
    for (let k = 1; k < hours.base.length - 1; k++) {
      const sample = hours.base[k].sample, turn = Math.abs((sample.windFrom - reference.windFrom + 540) % 360 - 180), parts = [];
      if (turn >= 30 && Math.max(sample.wind, reference.wind) >= 8) parts.push(`dreht von ${compass(reference.windFrom)} auf ${compass(sample.windFrom)}`);
      if (sample.wind >= reference.wind + 10) parts.push(`frischt auf ${Math.round(sample.wind)} km/h auf`);
      else if (sample.wind <= reference.wind - 10) parts.push(`lässt auf ${Math.round(sample.wind)} km/h nach`);
      if (!parts.length) continue;
      add(k * 60, 'wind', `Wind ${parts.join(' und ')}${parts[0].startsWith('dreht') ? ' · eine Flanke kann zur Front werden' : ''}`, `Wind ${parts.join(' und ')}`);
      reference = sample;
    }
    const beyond = (sample, level) => sample.lengthM.slice(level).reduce((sum, value) => sum + value, 0);
    for (const [level, text] of [[2, 'Basis: Saum teils über 1,2 m Flammenlänge · dort reicht Handwerkzeug nicht'], [3, 'Basis: Saum teils über 2,4 m Flammenlänge · Front dort schwer zu halten']]) {
      const first = runs.base.profile.findIndex(sample => sample.totalM > 0 && beyond(sample, level) >= .04 * sample.totalM);
      if (first >= 0) add(first <= 1 ? 0 : runs.base.profile[first].minutes, 'attack', text);
    }
    let crown = Infinity;
    for (let k = 0; k < runs.worst.arrival.length; k++) if (runs.worst.front.crowned[k] && runs.worst.arrival[k] < crown) crown = runs.worst.arrival[k];
    add(crown, 'attack', 'Ungünstig: Kronenfeuer möglich · Front nicht direkt angreifbar');
    // One entry per place or route, at the earliest (unfavourable) arrival, with the base time alongside.
    for (const item of [...places.slice(0, 5), ...routes.slice(0, 4)]) add(item.worst, 'arrival', `${item.name} frühestens erreicht${item.base <= horizonMin ? ` · Basis ${hhmm(outcome.startMs + item.base * 60000)}` : ' · Basis nicht im Zeitraum'}`, `${item.name} frühestens erreicht`);
    return events.sort((a, b) => a.minutes - b.minutes);
  }
  async function compute(origin, settings, id) {
    const notes = {}, startMs = origin.startMs, horizonMin = settings.horizon * 60;
    status(settings.weather === 'custom' ? 'Eigenes Wetterszenario wird vorbereitet …' : 'Wetterprognose wird geladen …');
    const greenRequest = loadVegetation(origin.lon, origin.lat, startMs);
    const [series, warnings] = settings.weather === 'custom' ? [customWeather(startMs), []] : await Promise.all([fetchWeather(origin.lat, origin.lon), fetchWarnings(origin.lat, origin.lon)]);
    const green = await greenRequest;
    if (!green) notes.vegetation = 'Vegetationsdaten (NASA GIBS) nicht erreichbar · feste Annahmen für die Feuchte lebender Pflanzen, keine Abreife berücksichtigt.';
    // Warned gusts enter the unfavourable scenario only; the base scenario keeps the forecast mean wind.
    const end = startMs + settings.horizon * 3600000, relevant = (warnings || []).filter(item => item.onsetMs <= end && !(item.expiresMs < startMs));
    const hours = {base: scenarioHours(series, startMs, settings.horizon, BASE, green), worst: scenarioHours(scenarios.warnedSeries(series, relevant), startMs, settings.horizon, WORST, green)};
    if (settings.weather !== 'custom') notes.warnings = warnings === null ? 'DWD-Warnungen für den Startpunkt nicht abrufbar · Gewitter- und Sturmböen können im stündlichen Modellwetter fehlen.' : null;
    if (id !== runId) return null;
    status('Landbedeckung und Gelände werden geladen, Ausbreitung wird berechnet …');
    coverZoom = 0;
    const lines = settings.lines.map(line => ({widthM: line.widthM, lines: [line.points]}));
    const context = {origin, notes, hours, horizonMin, crops: scenarios.cropsBurn(settings.crops, startMs), forest: settings.forest === 'map' ? 5 : Number(settings.forest), fuel: settings.fuel, loadCover, loadElevation, lines,
      loadForestType: settings.forest === 'map' ? loadForestType : undefined,
      onFallback: kind => { notes[kind] = NOTES[kind]; }, pause: () => new Promise(resolve => setTimeout(resolve))}; // the pause keeps the page responsive between runs
    if (settings.fuel !== 'auto') notes.cover = `Einheitlicher Brennstoff: ${COVER[settings.fuel]} · Gewässer, Ortslagen, Straßen und Bahnlinien nicht berücksichtigt`;
    const runs = {base: await scenarioRun(context, BASE), worst: await scenarioRun(context, WORST)};
    // With drawn lines the base scenario is also run without them, so their modelled effect can be stated.
    const unchecked = lines.length ? await scenarioRun({...context, lines: []}, BASE) : null;
    if (id !== runId) return null;
    if (settings.fuel === 'auto' && !notes.cover && !context.crops) notes.crops = settings.crops === 'auto' ? 'Acker gilt von Oktober bis Mai als nicht brennbar (grün oder kahl). Unter „Acker“ umstellbar.' : 'Acker als nicht brennbar angenommen.';
    const levels = settings.horizon === 3 ? [1, 2, 3] : settings.horizon === 6 ? [1, 3, 6] : [1, 3, 6, 12];
    const describe = (run, minutes) => ({...spread.summary(run.grid, run.arrival, minutes, origin.lon, origin.lat), polygons: spread.isochrone(run.grid, run.arrival, minutes)});
    const thresholds = levels.map(value => ({hours: value, base: describe(runs.base, value * 60), worst: describe(runs.worst, value * 60)}));
    const elapsed = (Date.now() - startMs) / 60000, shares = {}, seen = new Set();
    let reached = 0;
    for (let k = 0; k < runs.worst.classes.length; k++) if (runs.worst.arrival[k] <= horizonMin && runs.worst.classes[k]) { shares[runs.worst.classes[k]] = (shares[runs.worst.classes[k]] || 0) + 1; reached++; }
    const places = runs.worst.places.filter(place => { const key = `${place.name}|${place.lon.toFixed(3)}|${place.lat.toFixed(3)}`; if (seen.has(key)) return false; seen.add(key); return true; }).map(place => {
      const near = run => spread.earliestNear(run.grid, run.arrival, place.lon, place.lat, PLACE_RADIUS[place.kind] || 300);
      const dx = (place.lon - origin.lon) * Math.cos(origin.lat * RAD) * 111195, dy = (place.lat - origin.lat) * 111195;
      return {...place, worst: near(runs.worst), base: near(runs.base), distanceM: Math.hypot(dx, dy), bearing: (Math.atan2(dx, dy) / RAD + 360) % 360};
    }).filter(place => place.worst <= horizonMin).sort((a, b) => a.worst - b.worst).slice(0, 12);
    const startArea = run => spread.summary(run.grid, run.arrival, 0, origin.lon, origin.lat).areaHa;
    // Glow time of the painted fire front: at least three grid cells at the mean head speed and a
    // visible share of the horizon. A drawing choice, not a modelled flame residence time.
    // Each fire picture covers only the part of its grid the fire reaches, so a small fire keeps its detail.
    for (const run of Object.values(runs)) {
      run.window = spread.reachedWindow(run.grid, run.arrival, horizonMin);
      const [west, south] = run.grid.lonLat(run.window[0], run.window[1]), [east, north] = run.grid.lonLat(run.window[2], run.window[3]);
      run.corners = [[west, north], [east, north], [east, south], [west, south]];
    }
    for (const run of Object.values(runs)) { run.line = spread.timeline(run.arrival); run.reach = spread.summary(run.grid, run.arrival, horizonMin, origin.lon, origin.lat).reachM; }
    for (const run of Object.values(runs)) run.glow = clamp(Math.max(3 * run.grid.cell / Math.max(spread.summary(run.grid, run.arrival, horizonMin, origin.lon, origin.lat).reachM / horizonMin, 1e-6), .06 * horizonMin), 5, horizonMin / 3);
    // Length of the active edge per attack class and the head speed, sampled over the run.
    const sampleTimes = Array.from({length: SAMPLES + 1}, (_, k) => k * horizonMin / SAMPLES);
    for (const run of Object.values(runs)) run.profile = spread.frontProfile(run.grid, run.arrival, run.front, sampleTimes);
    // Third reading: the base run with the forces entered (spread.contain); the unsuppressed runs stay as they are.
    let suppressed = null;
    if (settings.forces) {
      const outcome = scenarios.suppressionRun(runs.base, settings.forces, horizonMin);
      suppressed = {...outcome, areas: levels.map(value => spread.summary(runs.base.grid, outcome.arrival, value * 60, origin.lon, origin.lat).areaHa),
        polygons: outcome.containedMin !== null ? spread.isochrone(runs.base.grid, runs.base.arrival, outcome.containedMin) : [], areaHa: outcome.containedMin !== null ? spread.summary(runs.base.grid, outcome.arrival, horizonMin, origin.lon, origin.lat).areaHa : null};
    }
    const outcome = {origin, settings, startMs, horizonMin, thresholds, runs, notes, places, hours, green, suppressed, startAreaHa: startArea(runs.base), startWorstHa: startArea(runs.worst),
      coverDate, coverZoom, computedAt: Date.now(), lines: settings.lines, warnings: settings.weather === 'custom' ? [] : relevant,
      withoutLinesHa: unchecked ? spread.summary(unchecked.grid, unchecked.arrival, horizonMin, origin.lon, origin.lat).areaHa : null,
      spots: runs.worst.spotCells.filter(item => item.minutes <= horizonMin).map(item => { const i = item.to % runs.worst.grid.nx, j = (item.to - i) / runs.worst.grid.nx, [lon, lat] = runs.worst.grid.lonLat(i, j); return {lon, lat, minutes: item.minutes, crown: Boolean(item.crown)}; }),
      routes: routeHits(runs, horizonMin),
      now: elapsed > 15 && elapsed < horizonMin ? {minutes: elapsed, polygons: spread.isochrone(runs.base.grid, runs.base.arrival, elapsed)} : null,
      shares: Object.entries(shares).map(([kind, count]) => [COVER[kind], count / reached]).filter(item => item[1] >= .005).sort((a, b) => b[1] - a[1])};
    // Places and routes shown on the map and in the countdown table, earliest first.
    outcome.targets = [...places.slice(0, 8), ...outcome.routes.slice(0, 6)].sort((a, b) => a.worst - b.worst).slice(0, 12);
    outcome.events = keyEvents(outcome);
    return outcome;
  }

  // ---- map ----------------------------------------------------------------------------------
  const collection = features => ({type: 'FeatureCollection', features});
  const multi = (polygons, properties) => ({type: 'Feature', geometry: {type: 'MultiPolygon', coordinates: polygons}, properties});
  function mapData() {
    const empty = collection([]);
    if (!result || !$('show-spread').checked) return {base: empty, worst: empty, now: empty, contained: empty, marks: empty, spots: empty, lines: lineFeatures(), origin: source ? originFeature() : empty};
    const time = hours => hhmm(result.startMs + hours * 3600000);
    // Rings are rounded for drawing; the table, the areas and the GeoJSON export use the unsmoothed rings.
    const multi = (polygons, properties) => ({type: 'Feature', geometry: {type: 'MultiPolygon', coordinates: polygons.map(rings => rings.map(ring => spread.smoothRing(ring)))}, properties});
    return {
      marks: marks(),
      base: collection(result.thresholds.filter(t => t.base.polygons.length).map(t => multi(t.base.polygons, {label: `${time(t.hours)} Uhr · +${t.hours} Std.`}))),
      worst: collection(result.thresholds.filter(t => t.worst.polygons.length).map(t => multi(t.worst.polygons, {label: `${time(t.hours)} Uhr · +${t.hours} Std. ungünstig`}))),
      now: collection(result.now?.polygons.length ? [multi(result.now.polygons, {label: 'jetzt · Modell'})] : []),
      contained: collection(result.suppressed?.polygons.length ? [multi(result.suppressed.polygons, {label: `eingedämmt ${time(result.suppressed.containedMin / 60)} Uhr · mit Brandbekämpfung (Modell)`})] : []),
      spots: collection(result.spots.map(item => ({type: 'Feature', geometry: {type: 'Point', coordinates: [item.lon, item.lat]}, properties: {minutes: item.minutes, crown: item.crown ? 1 : 0}}))),
      lines: lineFeatures(),
      origin: originFeature()
    };
  }
  // Drawn containment lines (and the line being drawn), labelled with their width.
  function lineFeatures() {
    const lines = [...drawing.lines, ...(drawing.current && drawing.current.points.length > 1 ? [drawing.current] : [])];
    return collection(lines.map(line => ({type: 'Feature', geometry: {type: 'LineString', coordinates: line.points}, properties: {label: `Sperrlinie ${line.widthM} m`}})));
  }
  function linesChanged() {
    const count = drawing.lines.length;
    $('spread-draw-undo').disabled = !count; $('spread-draw-clear').disabled = !count;
    $('spread-lines-note').textContent = drawing.active ? 'In die Karte klicken, um Punkte zu setzen · Doppelklick oder „Linie abschließen“ beendet die Linie · Esc bricht ab.'
      : count ? `${count} Sperrlinie${count === 1 ? '' : 'n'} (${drawing.lines.map(line => line.widthM + ' m').join(', ')}) · gelten als gehalten, wo sie breiter als die modellierte Flammenlänge sind; im ungünstigen Szenario kann Flugfeuer sie überspringen.${result && drawing.changed ? ' Geändert: „Berechnen“ rechnet mit dem neuen Stand.' : ''}`
      : 'Keine Sperrlinien. Gezeichnete Linien gelten als gehalten, wo sie breiter als die modellierte Flammenlänge sind.';
    if (typeof map !== 'undefined' && map?.getSource('spread-lines')) map.getSource('spread-lines').setData(lineFeatures());
    else drawMap();
  }
  function setDrawing(active) {
    if (typeof map === 'undefined' || !map) { status('Die Karte ist nicht verfügbar.'); return; }
    // A double-click adds its two clicks as points; repeated points are dropped.
    if (drawing.current) drawing.current.points = drawing.current.points.filter((point, k, all) => !k || Math.hypot(point[0] - all[k - 1][0], point[1] - all[k - 1][1]) > 1e-5);
    if (!active && drawing.current?.points.length > 1) { drawing.lines.push(drawing.current); drawing.changed = true; }
    drawing.current = active ? {widthM: Number($('spread-line-width').value), points: []} : null;
    drawing.active = active;
    if (active) { picking = false; $('spread-pick').textContent = 'Zündpunkt auf Karte setzen'; map.doubleClickZoom.disable(); $('map').scrollIntoView({behavior: reducedMotion ? 'auto' : 'smooth', block: 'center'}); }
    else setTimeout(() => map.doubleClickZoom.enable(), 0);
    map.getCanvas().style.cursor = active ? 'crosshair' : '';
    $('spread-draw').textContent = active ? 'Linie abschließen' : 'Sperrlinie zeichnen'; $('spread-draw').setAttribute('aria-pressed', String(active));
    linesChanged();
  }
  function originFeature() {
    return collection(source ? [source.geometry ? {type: 'Feature', geometry: source.geometry, properties: {}} : {type: 'Feature', geometry: {type: 'Point', coordinates: [source.lon, source.lat]}, properties: {}}] : []);
  }
  // Places and routes in the path of the modelled fire, with a countdown to the earliest modelled arrival.
  function marks() {
    if (!result || !$('show-spread').checked) return collection([]);
    const minutes = at ?? result.horizonMin;
    return collection(result.targets.filter(item => Number.isFinite(item.lon) && Number.isFinite(item.lat)).map(item => {
      const state = item.base <= minutes ? 2 : item.worst <= minutes ? 1 : 0;
      return {type: 'Feature', geometry: {type: 'Point', coordinates: [item.lon, item.lat]}, properties: {state, label: `${item.name} · ${state === 2 ? 'erreicht' : state === 1 ? 'erreicht (ungünstig)' : `frühestens in ${span(Math.ceil(item.worst - minutes))} Std.`}`}};
    }));
  }
  const marksKey = data => data.features.map(feature => feature.properties.label).join('|');
  function drawMarks() {
    const data = marks(), key = marksKey(data), target = typeof map !== 'undefined' && map ? map.getSource('spread-marks') : null;
    // Spot fires appear once the model time has reached them.
    if (result && map?.getLayer('spread-spots')) map.setFilter('spread-spots', ['<=', ['get', 'minutes'], at ?? result.horizonMin]);
    if (!target || key === marked) return;
    target.setData(data); marked = key;
  }
  // The fire itself is painted per pixel into two canvases (unfavourable below, base on top) that
  // the map stretches over each scenario's grid, so it also drapes over 3D terrain.
  function drawFire() {
    if (typeof map === 'undefined' || !map) return;
    const visible = Boolean(result) && $('show-spread').checked;
    for (const key of ['worst', 'base']) {
      const layer = pictures[key], id = 'spread-fire-' + key, run = visible ? result.runs[key] : null;
      if (layer.gl) gpuDraw(layer, run, key, at ?? result?.horizonMin ?? 0);
      else if (run && view() === 'ops') spread.paintFront(run.grid, run.arrival, run.front, at ?? result.horizonMin, FIRE_SIZE, {...OPS[key], window: run.window, bandM: (key === 'base' ? 1.7 : 1.2) * run.grid.cell, casingM: .7 * run.grid.cell}, layer.image.data);
      else if (run) spread.paint(run.grid, run.arrival, at ?? result.horizonMin, FIRE_SIZE, {glow: run.glow, stops: PALETTE[key], window: run.window}, layer.image.data);
      else layer.image.data.fill(0);
      if (!layer.gl) layer.context.putImageData(layer.image, 0, 0);
      const existing = map.getSource(id), placed = run || layer.run;
      if (!placed) continue; // nothing has been modelled yet, so there is no extent to place the picture on
      const corners = placed.corners;
      if (!existing) map.addSource(id, {type: 'canvas', canvas: layer.canvas, coordinates: corners, animate: true});
      else { if (layer.shown !== placed) existing.setCoordinates(corners); existing.play(); }
      layer.run = placed; layer.shown = placed;
    }
    // The map copies a canvas only while its source is playing; let it rest once nothing changes.
    clearTimeout(settle);
    settle = setTimeout(() => { if (!playing) for (const key of ['worst', 'base']) map.getSource('spread-fire-' + key)?.pause(); }, 500);
  }
  function drawMap() {
    if (typeof map === 'undefined' || !map) return;
    clearTimeout(redraw);
    const data = mapData();
    // Existing sources take new data at any time; adding sources fails while a style is still
    // loading (for example right after a basemap switch), so that case is retried.
    try {
      for (const [id, value] of [['spread-base', data.base], ['spread-worst', data.worst], ['spread-now', data.now], ['spread-contained', data.contained], ['spread-origin', data.origin], ['spread-marks', data.marks], ['spread-spots', data.spots], ['spread-lines', data.lines]]) {
        if (map.getSource(id)) map.getSource(id).setData(value); else map.addSource(id, {type: 'geojson', data: value});
      }
      marked = marksKey(data.marks);
      drawFire(); addLayers(); attempts = 0;
    } catch { if (++attempts < 60) redraw = setTimeout(drawMap, 300); }
  }
  function addLayers() {
    const font = ['Noto Sans Regular'], halo = {'text-halo-color': '#1b1b1b', 'text-halo-width': 1.4};
    // Time rings are pale lines on a dark casing so they read on light maps, dark maps and imagery.
    const layers = [
      {id: 'spread-fire-worst', type: 'raster', source: 'spread-fire-worst', paint: {'raster-fade-duration': 0}},
      {id: 'spread-fire-base', type: 'raster', source: 'spread-fire-base', paint: {'raster-fade-duration': 0}},
      {id: 'spread-worst-casing', type: 'line', source: 'spread-worst', paint: {'line-color': '#1b1b1b', 'line-width': 2.6, 'line-opacity': .35}},
      {id: 'spread-worst-line', type: 'line', source: 'spread-worst', paint: {'line-color': '#ffd98a', 'line-width': 1.3, 'line-dasharray': [4, 3]}},
      {id: 'spread-casing', type: 'line', source: 'spread-base', paint: {'line-color': '#1b1b1b', 'line-width': 3, 'line-opacity': .45}},
      {id: 'spread-line', type: 'line', source: 'spread-base', paint: {'line-color': '#ffffff', 'line-width': 1.4}},
      {id: 'spread-now-line', type: 'line', source: 'spread-now', paint: {'line-color': '#4d9dff', 'line-width': 2.4}},
      {id: 'spread-contained-casing', type: 'line', source: 'spread-contained', paint: {'line-color': '#ffffff', 'line-width': 4.2, 'line-opacity': .8}},
      {id: 'spread-contained-line', type: 'line', source: 'spread-contained', paint: {'line-color': '#1f8a4c', 'line-width': 2.2, 'line-dasharray': [2, 1.5]}},
      {id: 'spread-contained-label', type: 'symbol', source: 'spread-contained', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 11, 'symbol-spacing': 480}, paint: {'text-color': '#d9ffe6', ...halo}},
      {id: 'spread-label', type: 'symbol', source: 'spread-base', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 11, 'symbol-spacing': 520}, paint: {'text-color': '#ffffff', ...halo}},
      {id: 'spread-worst-label', type: 'symbol', source: 'spread-worst', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 10, 'symbol-spacing': 640}, paint: {'text-color': '#ffe2a6', ...halo}},
      {id: 'spread-now-label', type: 'symbol', source: 'spread-now', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 11, 'symbol-spacing': 420}, paint: {'text-color': '#cfe4ff', ...halo}},
      {id: 'spread-spots', type: 'circle', source: 'spread-spots', filter: ['<=', ['get', 'minutes'], ['literal', 1e9]], paint: {'circle-radius': ['case', ['==', ['get', 'crown'], 1], 3.5, 2.5], 'circle-color': ['case', ['==', ['get', 'crown'], 1], '#ff5a36', '#ffb347'], 'circle-opacity': .85, 'circle-stroke-color': '#5a2d00', 'circle-stroke-width': .8}},
      {id: 'spread-lines-casing', type: 'line', source: 'spread-lines', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#ffffff', 'line-width': 6, 'line-opacity': .85}},
      {id: 'spread-lines', type: 'line', source: 'spread-lines', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#1756c9', 'line-width': 3}},
      {id: 'spread-lines-label', type: 'symbol', source: 'spread-lines', layout: {'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 11}, paint: {'text-color': '#0d3c8f', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4}},
      {id: 'spread-origin-area', type: 'line', source: 'spread-origin', filter: ['!=', ['geometry-type'], 'Point'], paint: {'line-color': '#111111', 'line-width': 2}},
      {id: 'spread-origin-point', type: 'circle', source: 'spread-origin', filter: ['==', ['geometry-type'], 'Point'], paint: {'circle-radius': 5, 'circle-color': '#111111', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2}},
      {id: 'spread-marks-dot', type: 'circle', source: 'spread-marks', paint: {'circle-radius': 5, 'circle-color': ['match', ['get', 'state'], 2, '#e23428', 1, '#ff9628', '#ffffff'], 'circle-stroke-color': '#1b1b1b', 'circle-stroke-width': 1.5}},
      {id: 'spread-marks-label', type: 'symbol', source: 'spread-marks', layout: {'text-field': ['get', 'label'], 'text-font': font, 'text-size': 12, 'text-anchor': 'left', 'text-offset': [.8, 0], 'text-max-width': 14, 'symbol-sort-key': ['-', 2, ['get', 'state']]}, paint: {'text-color': ['match', ['get', 'state'], 2, '#ffd2cc', 1, '#ffe0b8', '#ffffff'], 'text-halo-color': '#1b1b1b', 'text-halo-width': 1.6}}
    ];
    if (map.getTerrain?.() && !map.getSource('spread-relief')) {
      // Shading from its own copy of the elevation tiles (sharing the terrain source causes artefacts) and a hazy horizon for depth.
      map.addSource('spread-relief', {type: 'raster-dem', tiles: ['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13});
      map.setSky?.({'sky-color': '#9bb9d6', 'horizon-color': '#e6dccb', 'fog-color': '#d8cfc0', 'fog-ground-blend': .55, 'horizon-fog-blend': .7, 'sky-horizon-blend': .7, 'atmosphere-blend': .6});
    }
    if (map.getSource('spread-relief')) layers.unshift({id: 'spread-relief', type: 'hillshade', source: 'spread-relief', paint: {'hillshade-exaggeration': .55, 'hillshade-shadow-color': '#16241c', 'hillshade-highlight-color': '#fff7e6', 'hillshade-accent-color': '#2c4136'}});
    // Keep satellite detections clickable above the model layers.
    const before = map.getLayer('zone-fill') ? 'zone-fill' : undefined;
    for (const layer of layers) if (!map.getLayer(layer.id) && map.getSource(layer.source)) map.addLayer(layer, layer.id === 'spread-relief' && map.getLayer('spread-fire-worst') ? 'spread-fire-worst' : before);
  }
  function legend() {
    const box = $('spread-legend'); box.replaceChildren();
    for (const key of ['clock', 'arrow', 'wind', 'front', 'next']) delete live[key];
    // Nothing is drawn for a start on ground that cannot burn, so the map needs no model legend then.
    box.hidden = !result || !$('show-spread').checked || !result.runs.worst.burnableIgnition;
    if (box.hidden) return;
    const keys = element('div', 'spread-keys'), key = (style, text, colour) => { const item = element('span', 'spread-key'), swatch = element('i', style); if (colour) swatch.style.background = colour; item.append(swatch, text); keys.append(item); };
    if (view() === 'ops') {
      keys.append(element('strong', '', 'Modell, keine Beobachtung · Flammenlänge am Saum'));
      for (const level of [1, 2, 3, 4]) key('spread-key-class', ATTACK_KEY[level], ATTACK_COLOUR[level]);
      key('spread-key-worst', 'ungünstig'); key('spread-key-ring', 'Zeitlinien');
      if (result?.suppressed?.polygons.length) key('spread-key-contained', 'eingedämmt mit Brandbekämpfung (Modell)');
      // Live readout: model time, wind of the hour, head speed and the next key moment.
      const readout = element('div', 'spread-live'), wind = element('span', 'spread-live-wind');
      live.clock = element('strong', ''); live.arrow = element('span', 'spread-wind-arrow', '↑'); live.arrow.setAttribute('aria-hidden', 'true'); live.wind = element('span', '');
      wind.append(live.arrow, live.wind);
      live.front = element('span', ''); live.next = element('span', 'spread-live-next');
      readout.append(live.clock, wind, live.front, live.next);
      box.append(keys, readout);
    } else {
      keys.append(element('strong', '', 'Ausbreitungsmodell'));
      key('spread-key-fire', 'Feuersaum → abgebrannt (Basis)'); key('spread-key-worst', 'ungünstiges Szenario'); key('spread-key-ring', 'Zeitlinien');
      if (result?.suppressed?.polygons.length) key('spread-key-contained', 'eingedämmt mit Brandbekämpfung (Modell)');
      box.append(keys, element('span', 'spread-key', [view() === 'effects' ? 'Flammen und Rauch illustrativ' : null, relief ? `Gelände ${RELIEF}-fach überhöht` : null, 'keine Beobachtung'].filter(Boolean).join(' · ')));
    }
    renderLive();
  }

  // ---- panel --------------------------------------------------------------------------------
  function describeSource() {
    if (!source) { $('spread-source').textContent = 'Kein Startpunkt gewählt. Zündpunkt auf der Karte setzen oder einen Wärmehinweis bzw. eine geprüfte Fläche anklicken.'; return; }
    $('spread-source').textContent = `Start: ${source.label} · ${source.lat.toFixed(4)}, ${source.lon.toFixed(4)} · Rechnung ab ${clock(source.startMs)}${source.note ? ' · ' + source.note : ''}`;
  }
  function row(cells, tag = 'td') { const tr = document.createElement('tr'); for (const cell of cells) tr.append(element(tag, '', cell)); return tr; }
  function reachText(item) { return item.areaHa > 0 && item.bearingDeg != null ? `${number.format(item.areaHa)} ha · bis ${distance(item.reachM)} nach ${compass(item.bearingDeg)}` : `${number.format(item.areaHa)} ha`; }
  // Where the land cover and forest type of a run come from, and how old the map is.
  function coverText(outcome) {
    const {settings, notes, runs} = outcome, typed = runs.base.forestShare;
    if (settings.fuel !== 'auto') return 'einheitlich gewählt (siehe Hinweis)';
    if (notes.cover) return 'nicht verfügbar (siehe Hinweis)';
    const stand = outcome.coverDate ? ', Stand ' + new Date(outcome.coverDate + 'T12:00:00Z').toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin'}) : '';
    const forest = settings.forest === '4' ? 'überall Laubwald (gewählt)' : settings.forest === '5' ? 'überall Nadel-/Mischwald (gewählt)' : notes.forest ? 'Karte nicht erreichbar, Nadel-/Mischwald angenommen'
      : typed === null ? 'kein Wald im Gebiet' : `CORINE Land Cover 2018 (BKG) für ${Math.round(typed * 100)} % der Waldfläche, sonst Nadel-/Mischwald angenommen`;
    return `OpenStreetMap (OpenFreeMap-Kacheln${stand}) · heutige Karte, nicht der Bewuchs am Brandtag · Waldart: ${forest}`;
  }
  function barrierText(outcome) {
    const {runs, lines} = outcome, parts = [`${runs.base.barrierCount} Abschnitte von Straßen, Wegen, Bahnlinien und Gewässern aus OpenStreetMap, Breiten angenommen`];
    if (outcome.coverZoom < 13) parts.push('bei diesem großen Rechengebiet nur größere Straßen, keine Wald- und Feldwege');
    if (lines.length) parts.push(`${lines.length} eingezeichnete Sperrlinie${lines.length === 1 ? '' : 'n'}`);
    parts.push('halten, wo sie breiter als die Flammenlänge des anlaufenden Saums sind');
    if (runs.worst.spots) parts.push(`ungünstig: ${runs.worst.spots} Flugfeuer${runs.worst.crownSpots ? `, davon ${runs.worst.crownSpots} aus brennenden Kronen` : ' über Lücken'}`);
    return parts.join(' · ');
  }
  // Satellite greenness and the live fuel moisture it gives, or the fixed values when it did not load.
  function vegetationText(outcome) {
    const base = outcome.hours.base[0].moisture, worst = outcome.hours.worst[0].moisture, green = outcome.green;
    const live = `Kraut ${base.herb} % / Holz ${base.woody} % Basis · ${worst.herb} % / ${worst.woody} % ungünstig`;
    if (!green) return `nicht verfügbar · feste Lebendfeuchte ${live}`;
    const from = new Date(green.composite + 'T12:00:00Z').toLocaleDateString('de-DE'), to = new Date(green.compositeEnd + 'T12:00:00Z').toLocaleDateString('de-DE');
    return `Grünanteil ${number.format(green.greenness * 100)} % des Zweijahresbereichs (NDVI ${number.format(green.ndvi)}, MODIS-Komposit ${from}–${to}, NASA GIBS, Umkreis 3 km) · Lebendfeuchte ${live} · abgereiftes Gras ${Math.round(base.cured * 100)} % Basis, ${Math.round(worst.cured * 100)} % ungünstig · Satellitenpixel 0,5–1 km, überwiegend Kronendach; macht die Annahmen nur trockener, nie feuchter`;
  }
  // The third reading in words: when the forces entered would contain the base fire, or why not.
  function suppressionText(outcome) {
    const fought = outcome.suppressed, groups = fought.plan.groups.filter(group => group.count > 0);
    const forces = groups.map(group => `${group.count} ${group.kind === 'engine' ? (group.count === 1 ? 'Löschfahrzeug' : 'Löschfahrzeuge') : (group.count === 1 ? 'Handtrupp à 20' : 'Handtrupps à 20')} ab Minute ${group.atMin}`).join(', ');
    const last = fought.steps.at(-1), km = value => number.format(value / 1000);
    const how = 'Linienbau direkt am Feuersaum mit Leistungswerten aus dem US-Feuerwehrhandbuch (NWCG PMS 410-1), nur wo die Flammen niedrig genug sind (Handtrupps unter 1,2 m, Fahrzeuge unter 2,4 m); Gelände, Wasserversorgung, Anfahrt und Luftfahrzeuge sind nicht gerechnet. In der Nachrechnung von 22 vergangenen Bränden war diese Lesart mit der voreingestellten Annahme fast immer viel zu optimistisch: Sie dämmte 20 der 22 Brände innerhalb von 90 Minuten ein, die realen Brände wuchsen auf ein Vielfaches. Dritte Lesart neben den Szenarien ohne Brandbekämpfung, kein Einsatzplan.';
    if (!groups.length) return 'Keine Kräfte eingegeben, daher keine Rechnung mit Brandbekämpfung.';
    if (fought.containedMin !== null) return `Mit Brandbekämpfung (Modell): ${forces}. Eingedämmt nach ${span(fought.containedMin)} Std. (${clock(outcome.startMs + fought.containedMin * 60000)}) bei ${number.format(fought.areaHa)} ha · gebaute Linie ${km(fought.builtM)} km. ${how}`;
    return `Mit Brandbekämpfung (Modell): ${forces}. Innerhalb von ${outcome.settings.horizon} Std. nicht eingedämmt · gebaute Linie ${km(fought.builtM)} km gegen ${km(last?.edgeM || 0)} km aktiven Saum${last?.hotM ? `, davon ${km(last.hotM)} km zu heiß für direkten Angriff` : ''}. ${how}`;
  }
  function renderResult() {
    const panel = $('spread-result'); panel.replaceChildren();
    panel.hidden = !result;
    $('spread-clear').disabled = !result && !source;
    $('spread-export').disabled = !result; $('spread-report').disabled = !result;
    stop(); at = null; legend(); syncEffects();
    $('spread-player').hidden = !result || !result.runs.worst.burnableIgnition;
    renderSituation();
    if (!result) return;
    $('spread-time').max = result.horizonMin; $('spread-time').value = result.horizonMin; timeLabel();
    const {runs, thresholds, hours, notes, settings} = result, first = hours.base[0], worstFirst = hours.worst[0], sample = first.sample;
    const last = thresholds.at(-1), grew = last.worst.areaHa > result.startWorstHa + runs.worst.grid.cell ** 2 / 20000;
    const wide = Boolean(result.origin.radiusM || result.origin.geometry), headline = element('p', 'spread-headline');
    if (!runs.worst.burnableIgnition) headline.textContent = 'Der Startpunkt liegt auf nicht brennbarer Fläche (Gewässer, Bebauung, Abbaufläche oder Acker außerhalb der Saison). Keine Ausbreitung berechnet.';
    else if (!grew) headline.textContent = `Unter diesen Bedingungen breitet sich das Modellfeuer nicht aus (Feinbrennstoff-Feuchte ${number.format(first.moisture.d1)} %${first.blocked ? ', Schneedecke' : ''}). Das ist keine Entwarnung für einen realen Brand.`;
    else headline.textContent = `Ohne Brandbekämpfung${result.lines.length ? ' außer den eingezeichneten Sperrlinien' : ''} könnte das Feuer nach ${last.hours} Std. zwischen ${number.format(last.base.areaHa)} ha (Basisszenario bei Prognosewind) und ${number.format(last.worst.areaHa)} ha (ungünstiges Szenario) erfassen${last.worst.bearingDeg != null ? ` · Hauptrichtung ${compass(last.worst.bearingDeg)}` : ''}.${wide ? ` Darin enthalten: ${number.format(result.startAreaHa)} ha ${result.origin.geometry ? 'Startfläche' : 'Startannahme'}.` : ''}`;
    panel.append(headline);
    if (result.lines.length && grew && result.withoutLinesHa !== null) panel.append(element('p', 'spread-note', `Mit ${result.lines.length === 1 ? 'der eingezeichneten Sperrlinie' : `den ${result.lines.length} eingezeichneten Sperrlinien`} gerechnet. ${Math.abs(result.withoutLinesHa - last.base.areaHa) < .05 * Math.max(last.base.areaHa, 1) ? `Die Fläche des Basisszenarios ändert sich dadurch nicht wesentlich (ohne Linien ${number.format(result.withoutLinesHa)} ha).` : `Ohne sie erfasst das Basisszenario nach ${last.hours} Std. ${number.format(result.withoutLinesHa)} ha statt ${number.format(last.base.areaHa)} ha.`} Ob eine Linie in der Wirklichkeit hält, hängt von Kräften, Wasser und Zeit ab, die das Modell nicht kennt.`));
    const table = element('table', 'spread-table'), head = document.createElement('thead'), body = document.createElement('tbody');
    const fought = result.suppressed;
    head.append(row(['Zeit nach Start', 'Basis · Prognosewind', 'Ungünstig', ...(fought ? ['Basis mit Brandbekämpfung'] : [])], 'th'));
    if (wide) body.append(row([`Start · ${clock(result.startMs)}`, `${number.format(result.startAreaHa)} ha · ${result.origin.geometry ? 'geprüfte Fläche' : 'Sensorumfeld als Startannahme, kein gemessener Brand'}`, 'wie Basis', ...(fought ? ['wie Basis'] : [])]));
    thresholds.forEach((threshold, k) => body.append(row([`+${threshold.hours} Std. · ${clock(result.startMs + threshold.hours * 3600000)}`, reachText(threshold.base), reachText(threshold.worst), ...(fought ? [`${number.format(fought.areas[k])} ha${fought.containedMin !== null && fought.containedMin <= threshold.hours * 60 ? ' · eingedämmt' : ''}`] : [])])));
    table.hidden = !runs.worst.burnableIgnition; // no areas to list when the start cannot burn
    table.append(head, body); panel.append(table);
    if (runs.worst.crownFire) panel.append(element('p', 'spread-warning', `Im ungünstigen Szenario überschreitet das Feuer im Nadelwald die Schwelle für Kronenfeuer. Die Front ist dort nicht direkt angreifbar. Brennende Kronen werfen Funken weiter als das Bodenfeuer (Albini 1979, angenommen: Gruppen von zehn Kiefern, 20 m hoch); ${runs.worst.crownSpots ? `${runs.worst.crownSpots} solche Flugfeuer sind gerechnet (rote Punkte), über Lücken und gehaltene Linien hinweg` : 'in dieser Rechnung entsteht daraus kein zusätzliches Flugfeuer'}. Die Weite ist eine Obergrenze, keine Vorhersage, wo Funken zünden.`));
    if (fought && runs.worst.burnableIgnition && grew) panel.append(element('p', 'spread-note', suppressionText(result)));
    if (result.now) panel.append(element('p', 'spread-note', `Seit dem Start sind ${number.format(result.now.minutes / 60)} Std. vergangen. Die blaue Linie zeigt den Modellstand des Basisszenarios für jetzt – keine Beobachtung.`));
    const facts = element('dl', 'spread-facts'), fact = (label, value) => { facts.append(element('dt', '', label), element('dd', '', value)); };
    if (runs.base.start) {
      const start = runs.base.start;
      fact('Front zu Beginn (Basis)', `${number.format(start.rosMPerMin)} m/min nach ${compass(start.directionDeg)} · Brennstoffmodell „${fire.FUEL_MODELS[start.fuelModel].name}“`);
      fact('Flammenlänge an der Front', `bis ${number.format(Math.max(runs.base.maxFlameM, .1))} m Basis · bis ${number.format(Math.max(runs.worst.maxFlameM, .1))} m ungünstig${runs.worst.crownFire ? ' (Abschnitte ohne Kronenfeuer)' : ''}`);
      const calm = fire.suppressionClass(runs.base.maxFlameM), severe = runs.worst.crownFire ? 4 : fire.suppressionClass(runs.worst.maxFlameM);
      fact('Bekämpfbarkeit (US-Richtwerte)', calm === severe ? `Flammenlänge ${SUPPRESSION[calm]}` : `Basis: Flammenlänge ${SUPPRESSION[calm]}. Ungünstig: ${SUPPRESSION[severe]}`);
    }
    fact(settings.weather === 'custom' ? 'Eigenes Wetterszenario' : 'Wetter zu Beginn (DWD ICON)', `Wind ${number.format(sample.wind)} km/h aus ${compass(sample.windFrom)}${Number.isFinite(sample.gust) ? `, Böen ${number.format(sample.gust)} km/h` : ''} · ${number.format(sample.temp)} °C · ${number.format(sample.humidity)} % Luftfeuchte`);
    fact('Feinbrennstoff-Feuchte (berechnet)', `${number.format(first.moisture.d1)} % Basis · ${number.format(worstFirst.moisture.d1)} % ungünstig · ungünstiger Wind ${number.format(worstFirst.wind)} km/h, Richtung ±20°`);
    fact('Bewuchs am Rechentag (Satellit)', vegetationText(result));
    if (result.shares.length) fact('Landbedeckung im ungünstigen Gebiet', result.shares.map(([name, share]) => `${name} ${Math.round(share * 100)} %`).join(' · '));
    fact('Landbedeckung', coverText(result));
    if (settings.fuel === 'auto' && !notes.cover) fact('Barrieren', barrierText(result));
    fact('Rechengitter', `Basis ${runs.base.grid.cell.toFixed(0)} m Zellen auf ${number.format(runs.base.grid.nx * runs.base.grid.cell / 1000)} km · ungünstig ${runs.worst.grid.cell.toFixed(0)} m auf ${number.format(runs.worst.grid.nx * runs.worst.grid.cell / 1000)} km${notes.terrain ? ' · ' + notes.terrain : ''}`);
    panel.append(facts);
    for (const item of result.warnings) panel.append(element('p', 'spread-warning', `Amtliche DWD-Warnung für den Startpunkt: ${item.headline} · ${clock(item.onsetMs)} bis ${Number.isFinite(item.expiresMs) ? clock(item.expiresMs) : 'auf Weiteres'}${item.gustKmh ? ` · Böen ab ${item.gustKmh} km/h im ungünstigen Szenario für diese Stunden angesetzt` : ''}. Gewitterböen und Winddrehungen in Schauern enthält das stündliche Modellwetter nur geglättet.`));
    for (const text of [notes.warnings, notes.vegetation, notes.cover, notes.crops, runs.worst.reachedEdge ? 'Das Feuer erreicht im ungünstigen Szenario den Rand des Rechengebiets (höchstens 20 km Kantenlänge). Die äußeren Linien sind dort abgeschnitten.' : null].filter(Boolean)) panel.append(element('p', 'spread-warning', text));
    if (!result.targets.length && settings.fuel === 'auto' && !notes.cover && grew) panel.append(element('p', 'spread-note', 'Kein kartierter Ort und keine Hauptverkehrslinie im modellierten Ausbreitungsgebiet.'));
  }
  // ---- operations readout: the situation at the chosen moment ---------------------------------
  // Builds the key moments and the situation table once per run; renderLive fills in the numbers.
  function renderSituation() {
    const list = $('spread-events'), box = $('spread-situation'), shown = Boolean(result) && result.runs.worst.burnableIgnition > 0;
    list.replaceChildren(); box.replaceChildren();
    list.hidden = !shown || !result.events.length; box.hidden = !shown;
    for (const key of ['events', 'bar', 'edge', 'head', 'weather', 'title', 'rows', 'current']) delete live[key];
    if (!shown) return;
    live.events = result.events.map(event => {
      const item = document.createElement('li'), button = element('button', 'spread-event spread-event-' + event.kind); button.type = 'button';
      button.append(element('b', '', hhmm(result.startMs + event.minutes * 60000)), ' ' + event.text);
      button.onclick = () => glide(event.minutes);
      item.append(button); list.append(item);
      return button;
    });
    live.title = element('h3', '');
    live.bar = element('div', 'spread-bar'); live.bar.setAttribute('role', 'img');
    for (const level of [1, 2, 3, 4]) { const part = element('span', ''); part.style.background = ATTACK_COLOUR[level]; live.bar.append(part); }
    const facts = element('dl', 'spread-facts'), fact = label => { const value = element('dd', ''); facts.append(element('dt', '', label), value); return value; };
    live.edge = fact('Aktiver Feuersaum (Basis)'); live.head = fact('Kopf des Feuers'); live.weather = fact('Wetter in dieser Stunde');
    box.append(live.title, live.bar, facts);
    const targets = result.targets;
    if (targets.length) {
      const table = element('table', 'spread-table'), head = document.createElement('thead'), body = document.createElement('tbody');
      head.append(row(['Ort / Verkehrslinie', 'Basis · Prognosewind', 'Ungünstig'], 'th'));
      live.rows = targets.map(item => {
        const line = row([item.distanceM != null ? `${item.name} · ${distance(item.distanceM)} ${compass(item.bearing)}` : `${item.name} · ${item.kind === 'rail' ? 'Bahn' : 'Straße'}`, '', '']);
        body.append(line);
        return {item, base: line.children[1], worst: line.children[2]};
      });
      table.append(head, body); box.append(table);
    }
    box.append(element('p', 'spread-note', 'Flammenlänge aus der Geschwindigkeit, mit der der Saum an dieser Stelle läuft: Kopf, Flanken und Rücken unterscheiden sich. Bedeutung der Stufen nach US-Richtwerten, in Deutschland nicht validiert: unter 1,2 m direkter Angriff in der Regel möglich · bis 2,4 m Fahrzeuge und Wasser nötig · bis 3,4 m Front schwer zu halten · darüber und bei Kronenfeuer kein direkter Angriff an der Front. Die Stufen bewerten nur die Flammenlänge: ein schneller Graskopf bleibt trotz niedriger Flammen gefährlich, deshalb steht die Kopfgeschwindigkeit daneben. Saumlängen sind Näherungen. Orte: Umkreis des Ortsmittelpunkts aus OpenStreetMap. Straßen, Wege, Bahnlinien und Gewässer halten das Modellfeuer nur, wo sie breiter als seine Flammenlänge sind; ihre Breiten sind Annahmen. Flugfeuer nur im ungünstigen Szenario und nur über Lücken; Brandbekämpfung nur als eingezeichnete Sperrlinien – das Modell ersetzt keine Erkundung.'));
    renderLive();
  }
  // Edge lengths and head speed between two samples of the profile.
  const profileAt = (run, minutes) => {
    const x = clamp(minutes / result.horizonMin * SAMPLES, 0, SAMPLES), k = Math.min(SAMPLES - 1, Math.floor(x)), t = x - k, a = run.profile[k], b = run.profile[k + 1], blend = (p, q) => p + (q - p) * t;
    return {lengthM: a.lengthM.map((value, level) => blend(value, b.lengthM[level])), totalM: blend(a.totalM, b.totalM), headRate: blend(a.headRate, b.headRate)};
  };
  function renderLive() {
    if (!result || !result.runs.worst.burnableIgnition) return;
    const minutes = at ?? result.horizonMin, runs = result.runs, base = profileAt(runs.base, minutes), worst = profileAt(runs.worst, minutes);
    const hour = clamp(Math.floor(minutes / 60), 0, result.hours.base.length - 2), sample = result.hours.base[hour].sample, now = result.startMs + minutes * 60000;
    const wind = `Wind ${Math.round(sample.wind)} km/h aus ${compass(sample.windFrom)}${Number.isFinite(sample.gust) && sample.gust > sample.wind + 2 ? `, Böen ${Math.round(sample.gust)} km/h` : ''}`;
    const speed = profile => profile.totalM > 0 ? `${number.format(profile.headRate)} m/min` : 'steht';
    const following = result.events.find(event => event.minutes > minutes + .5);
    if (live.clock) {
      live.clock.textContent = `${hhmm(now)} Uhr · +${span(minutes)} Std.`;
      live.arrow.style.transform = `rotate(${Math.round(sample.windFrom + 180 - (typeof map !== 'undefined' && map ? map.getBearing() : 0))}deg)`;
      live.wind.textContent = wind;
      live.front.textContent = base.totalM > 0 || worst.totalM > 0 ? `Kopf ${speed(base)} · ungünstig ${speed(worst)} · Saum ca. ${distance(base.totalM)}` : 'kein aktiver Saum';
      live.next.textContent = following ? `In ${span(following.minutes - minutes)} Std.: ${following.brief}` : '';
    }
    if (!live.title) return;
    live.title.textContent = `Modell-Lage um ${hhmm(now)} Uhr · +${span(minutes)} Std. nach Start`;
    const parts = [1, 2, 3, 4].filter(level => base.lengthM[level] >= 10).map(level => `${distance(base.lengthM[level])} ${ATTACK[level]}`);
    live.edge.textContent = base.totalM > 0 ? `ca. ${distance(base.totalM)} · ${parts.join(' · ')}` : 'kein aktiver Saum';
    [...live.bar.children].forEach((part, k) => { part.style.flexGrow = base.lengthM[k + 1]; });
    live.bar.hidden = !(base.totalM > 0);
    live.bar.setAttribute('aria-label', `Anteile des aktiven Saums nach Flammenlänge: ${parts.join(', ')}`);
    const severe = worst.lengthM[3] + worst.lengthM[4];
    live.head.textContent = !(worst.totalM > 0) ? `Basis ${speed(base)} · ungünstig steht` : `Basis ${speed(base)} · ungünstig ${speed(worst)}, Saum ca. ${distance(worst.totalM)}${severe >= 10 ? `, davon ${distance(severe)} über 2,4 m Flammenlänge oder Kronenfeuer` : ''}`;
    live.weather.textContent = `${wind} · ${number.format(sample.temp)} °C · ${number.format(sample.humidity)} % Luftfeuchte · Feinbrennstoff-Feuchte ${number.format(result.hours.base[hour].moisture.d1)} %`;
    const cell = value => value > result.horizonMin ? 'nicht im Zeitraum' : value <= minutes ? `erreicht · ${hhmm(result.startMs + value * 60000)} Uhr` : `in ${span(Math.ceil(value - minutes))} Std. · ${hhmm(result.startMs + value * 60000)} Uhr`;
    for (const line of live.rows || []) {
      const texts = [cell(line.item.base), cell(line.item.worst)];
      [line.base, line.worst].forEach((target, k) => { if (target.textContent !== texts[k]) { target.textContent = texts[k]; target.className = texts[k].startsWith('erreicht') ? 'spread-reached' : ''; } });
    }
    const current = result.events.findLastIndex(event => event.minutes <= minutes + .5);
    if (current !== live.current) { live.events.forEach((button, k) => button.classList.toggle('spread-event-now', k === current)); live.current = current; }
  }
  // ---- flames and smoke -------------------------------------------------------------------
  // Illustration on a canvas above the map. Where flames stand and which way the smoke drifts come
  // from the model (the cells burning at the shown minute and the model wind of that hour). The
  // size, height and density of flames and smoke are drawing choices and carry no measurement.
  const effects = {canvas: null, context: null, sprites: null, flames: [], smoke: [], frame: null, last: 0};
  function glowSprite(stops) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d'), gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [offset, colour] of stops) gradient.addColorStop(offset, colour);
    context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
    return canvas;
  }
  const effectsWanted = () => Boolean(result) && result.runs.worst.burnableIgnition > 0 && $('show-spread').checked && view() === 'effects' && typeof map !== 'undefined' && Boolean(map);
  function syncEffects() {
    if (!effectsWanted()) {
      cancelAnimationFrame(effects.frame); effects.frame = null; effects.flames.length = effects.smoke.length = 0;
      effects.context?.clearRect(0, 0, effects.canvas.width, effects.canvas.height);
      return;
    }
    if (!effects.canvas) {
      effects.canvas = document.createElement('canvas'); effects.canvas.className = 'spread-effects'; effects.canvas.setAttribute('aria-hidden', 'true');
      map.getCanvasContainer().append(effects.canvas); effects.context = effects.canvas.getContext('2d');
      effects.sprites = {
        base: glowSprite([[0, 'rgba(255,252,228,1)'], [.22, 'rgba(255,220,105,.92)'], [.5, 'rgba(252,128,34,.6)'], [1, 'rgba(196,38,10,0)']]),
        worst: glowSprite([[0, 'rgba(255,236,170,.9)'], [.35, 'rgba(250,176,66,.6)'], [1, 'rgba(226,120,30,0)']]),
        dark: glowSprite([[0, 'rgba(48,44,42,.95)'], [.5, 'rgba(72,68,66,.55)'], [1, 'rgba(92,88,86,0)']]),
        pale: glowSprite([[0, 'rgba(206,202,196,.85)'], [.5, 'rgba(188,184,178,.45)'], [1, 'rgba(176,172,166,0)']])
      };
    }
    if (!effects.frame) {
      // Pre-roll four seconds so the plume is already developed when the picture appears.
      effects.flames.length = effects.smoke.length = 0; effects.last = performance.now();
      for (let k = 0; k < 100; k++) effectsFrame(effects.last + 40, true);
      effects.last = performance.now(); effects.frame = requestAnimationFrame(effectsFrame);
    }
  }
  // `silent` advances the particles without drawing or scheduling the next frame (used for the pre-roll).
  function effectsFrame(now, silent = false) {
    if (!silent) {
      if (!effectsWanted()) { effects.frame = null; syncEffects(); return; }
      effects.frame = requestAnimationFrame(effectsFrame);
    }
    const dt = Math.min(.1, (now - effects.last) / 1000), box = map.getContainer().getBoundingClientRect();
    effects.last = now;
    if (!box.width || !silent && (box.bottom < 0 || box.top > innerHeight)) return; // map scrolled out of view
    const ratio = Math.min(1.5, devicePixelRatio || 1), {canvas, context, sprites} = effects;
    if (canvas.width !== Math.round(box.width * ratio) || canvas.height !== Math.round(box.height * ratio)) { canvas.width = Math.round(box.width * ratio); canvas.height = Math.round(box.height * ratio); }
    context.setTransform(ratio, 0, 0, ratio, 0, 0); context.clearRect(0, 0, box.width, box.height);
    const minutes = at ?? result.horizonMin, origin = result.origin, kx = 111195 * Math.cos(origin.lat * RAD), ky = 111195;
    const reach = result.thresholds.at(-1).worst.reachM + (origin.radiusM || origin.extentM || 0) + 400, right = (map.getBearing() + 90) * RAD, pitch = Math.sin(map.getPitch() * RAD);
    // Pixels per metre at nine points of the scene: with a tilted camera distant particles are smaller.
    const lattice = [];
    for (const v of [-1, 0, 1]) for (const u of [-1, 0, 1]) {
      const lon = origin.lon + u * reach / kx, lat = origin.lat + v * reach / ky, p = map.project([lon, lat]), q = map.project([lon + 200 * Math.sin(right) / kx, lat + 200 * Math.cos(right) / ky]);
      lattice.push(Math.hypot(q.x - p.x, q.y - p.y) / 200);
    }
    const scaleAt = (x, y) => {
      const u = clamp(x / reach + 1, 0, 1.999), v = clamp(y / reach + 1, 0, 1.999), i = Math.floor(u), j = Math.floor(v), tx = u - i, ty = v - j;
      return (lattice[j * 3 + i] * (1 - tx) + lattice[j * 3 + i + 1] * tx) * (1 - ty) + (lattice[(j + 1) * 3 + i] * (1 - tx) + lattice[(j + 1) * 3 + i + 1] * tx) * ty;
    };
    // Particle sizes follow each scenario's own fire, kept within what the current view can show.
    const view = box.width / Math.max(lattice[4], 1e-9);
    const hour = result.hours.base[Math.min(result.hours.base.length - 1, Math.floor(minutes / 60))], toward = (hour.windFrom + 180) * RAD, strength = Math.min(1, hour.wind / 45), wx = Math.sin(toward), wy = Math.cos(toward);
    const some = mean => Math.floor(mean) + (Math.random() < mean % 1 ? 1 : 0), spreadOf = (low, high) => low + Math.random() * (high - low);
    for (const [key, flameRate, smokeRate] of [['base', 260, 60], ['worst', 130, 36]]) {
      const run = result.runs[key], grid = run.grid, [from, to] = spread.burning(run.line, minutes, run.glow * .6), cells = to - from;
      if (!cells) continue;
      const size = clamp(2.5 * run.reach + 400, .2 * view, Math.min(view, 3 * reach));
      const share = Math.min(1, cells / 6), vigour = key === 'base' ? .75 + .18 * fire.suppressionClass(run.maxFlameM) : 1.15;
      const emit = () => { const cell = run.line.cells[from + Math.floor(Math.random() * cells)], i = cell % grid.nx, j = (cell - i) / grid.nx; return [(i + Math.random() - .5 - (grid.nx - 1) / 2) * grid.cell, (j + Math.random() - .5 - (grid.ny - 1) / 2) * grid.cell]; };
      for (let n = some(flameRate * share * dt); n > 0 && effects.flames.length < 1000; n--) {
        const [x, y] = emit();
        effects.flames.push({x, y, z: 0, vx: wx * strength * size * .03, vy: wy * strength * size * .03, vz: size * spreadOf(.02, .05) * vigour, age: 0, life: spreadOf(.28, .75), radius: size * spreadOf(.006, .014) * vigour, key});
      }
      for (let n = some(smokeRate * share * dt); n > 0 && effects.smoke.length < 800; n--) {
        const [x, y] = emit(), drift = size * (.05 + .17 * strength) * spreadOf(.7, 1.3);
        effects.smoke.push({x, y, z: size * .004, vx: wx * drift + size * spreadOf(-.012, .012), vy: wy * drift + size * spreadOf(-.012, .012), vz: size * .085 * (1 - .5 * strength) * spreadOf(.7, 1.3), age: 0, life: spreadOf(2.8, 5.5), radius: size * .013, grow: size * spreadOf(.05, .1), key});
      }
    }
    const draw = (list, paint) => {
      let kept = 0;
      for (const particle of list) {
        particle.age += dt;
        if (particle.age >= particle.life) continue;
        particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.z += particle.vz * dt;
        list[kept++] = particle;
        const point = map.project([origin.lon + particle.x / kx, origin.lat + particle.y / ky]), scale = scaleAt(particle.x, particle.y);
        paint(particle, point.x, point.y - particle.z * scale * pitch, scale, particle.age / particle.life);
      }
      list.length = kept;
    };
    const stamp = (sprite, x, y, radius, alpha) => { if (silent || alpha < .01 || x < -radius || y < -radius || x > box.width + radius || y > box.height + radius) return; context.globalAlpha = Math.min(1, alpha); context.drawImage(sprite, x - radius, y - radius, 2 * radius, 2 * radius); };
    context.globalCompositeOperation = 'source-over';
    draw(effects.smoke, (particle, x, y, scale, progress) => {
      particle.vz *= 1 - .22 * dt; // the plume levels off as it cools
      const radius = clamp((particle.radius + particle.grow * progress) * scale, 3, 260), alpha = Math.min(1, progress / .12) * (1 - progress) ** 1.2 * (particle.key === 'base' ? .52 : .34);
      stamp(sprites.dark, x, y, radius, alpha * (1 - progress)); stamp(sprites.pale, x, y, radius, alpha * progress * .9);
    });
    context.globalCompositeOperation = 'lighter';
    draw(effects.flames, (particle, x, y, scale, progress) => stamp(sprites[particle.key], x, y, clamp(particle.radius * scale * (1 - .45 * progress), 3.2, 36), Math.sin(Math.PI * progress) * (particle.key === 'base' ? .9 : .5)));
    context.globalAlpha = 1; context.globalCompositeOperation = 'source-over';
  }

  // ---- time slider, playback and 3D view ---------------------------------------------------
  function timeLabel() {
    const minutes = at === null ? result.horizonMin : at, area = run => number.format(spread.summary(run.grid, run.arrival, minutes, result.origin.lon, result.origin.lat).areaHa);
    $('spread-time-label').textContent = `${at === null ? 'Endstand ' : ''}+${Math.floor(minutes / 60)}:${String(Math.floor(minutes % 60)).padStart(2, '0')} Std. · ${clock(result.startMs + minutes * 60000)} · Basis ${area(result.runs.base)} ha · ungünstig ${area(result.runs.worst)} ha`;
  }
  function setTime(minutes) {
    minutes = Math.max(0, minutes); // a frame's timestamp can lie just before the click that started it
    at = minutes >= result.horizonMin ? null : minutes;
    $('spread-time').value = minutes; timeLabel(); renderLive();
    try { drawFire(); drawMarks(); } catch { drawMap(); } // a style that is still loading cannot take the picture yet; drawMap retries
  }
  function stop() { cancelAnimationFrame(playing); clearTimeout(playing); cancelAnimationFrame(gliding); playing = null; gliding = null; $('spread-play').textContent = '▶ Ablauf zeigen'; }
  // Moves the model time to a key moment in a short eased sweep instead of a jump.
  function glide(target) {
    stop();
    if (!result) return;
    const from = at ?? result.horizonMin, began = performance.now(), run = result;
    if (reducedMotion || Math.abs(target - from) < 1) { setTime(target); return; }
    const frame = now => {
      if (result !== run) return;
      const t = clamp((now - began) / 650, 0, 1);
      setTime(from + (target - from) * t * t * (3 - 2 * t));
      gliding = t < 1 ? requestAnimationFrame(frame) : null;
    };
    gliding = requestAnimationFrame(frame);
  }
  // Plays the whole horizon frame by frame: about 24 seconds in the operations view, so the key moments
  // can be read, 14 seconds otherwise; with reduced motion in 12 calm steps.
  function play() {
    if (playing) { stop(); return; }
    if (!result) return;
    const total = result.horizonMin, duration = view() === 'ops' ? 24000 : 14000;
    let minutes = at === null ? 0 : at, last = performance.now();
    // In the tilted view the camera sweeps slowly around the fire, until the user moves the map.
    orbit = !reducedMotion && view() !== 'ops' && map?.getPitch() > 20 ? {bearing: map.getBearing(), from: minutes} : null;
    // The sweep also pulls back gently as the fire grows, so the front stays in view.
    const advance = amount => { minutes += amount; if (orbit) map.jumpTo({bearing: orbit.bearing + 26 * Math.sin((minutes - orbit.from) / Math.max(total - orbit.from, 1) * Math.PI), zoom: map.getZoom() + (tiltedZoom(Math.min(minutes, total)) - map.getZoom()) * .08}); if (minutes >= total) { setTime(total); stop(); return false; } setTime(minutes); return true; };
    const frame = now => { const elapsed = Math.max(0, now - last); last = now; if (advance(Math.min(elapsed, 500) / duration * total)) playing = requestAnimationFrame(frame); };
    const step = () => { if (advance(total / 12)) playing = setTimeout(step, 700); };
    if (orbit) map.jumpTo({center: [result.origin.lon, result.origin.lat], zoom: tiltedZoom(minutes)});
    $('spread-play').textContent = '❚❚ Pause'; setTime(minutes);
    playing = reducedMotion ? setTimeout(step, 700) : requestAnimationFrame(frame);
  }
  // Zoom for the tilted view at one moment: close on the base fire, with part of the unfavourable
  // spread in view; the rest runs towards the horizon because the camera looks along the spread.
  function tiltedZoom(minutes) {
    const origin = result.origin, reach = run => spread.summary(run.grid, run.arrival, minutes, origin.lon, origin.lat).reachM;
    const far = Math.max(1.5 * reach(result.runs.base), .45 * reach(result.runs.worst)) + (origin.radiusM || origin.extentM || 0) + 500;
    return clamp(Math.log2(78271.5 * Math.cos(origin.lat * RAD) * map.getContainer().clientWidth / (2.2 * far)), 8, 15.5);
  }
  // Frames the modelled area; in 3D the camera looks along the main direction of spread.
  function frameMap(tilted) {
    if (!result || typeof map === 'undefined' || !map) return;
    const grid = result.runs.worst.grid, [west, south, east, north] = grid.bounds(), last = result.thresholds.at(-1).worst, far = last.reachM + (result.origin.radiusM || result.origin.extentM || 0) + 400, share = Math.min(1, far / (grid.nx * grid.cell / 2));
    const pad = (a, b) => [(a + b) / 2 - (b - a) / 2 * share, (a + b) / 2 + (b - a) / 2 * share], [w, e] = pad(west, east), [s, n] = pad(south, north), duration = reducedMotion ? 0 : 700;
    if (tilted) map.easeTo({center: [result.origin.lon, result.origin.lat], zoom: tiltedZoom(at ?? result.horizonMin), pitch: relief ? 70 : 60, bearing: last.bearingDeg ?? 0, duration});
    else { const corners = result.runs.worst.corners; map.fitBounds(corners ? [corners[3], corners[1]] : [[w, s], [e, n]], {padding: {top: 120, bottom: 56, left: 36, right: 56}, duration, maxZoom: 15}); }
  }
  async function toggle3d() {
    const select = $('map-dimension'), on = select.value !== '3d';
    select.value = on ? '3d' : '2d';
    relief = on && view() !== 'ops'; label3d();
    if (on) map.setMaxPitch(75);
    await changeDimension();
    applyRelief(); legend();
    if (on) frameMap(true);
  }
  // The illustrative fire views exaggerate the relief; a basemap switch rebuilds the style at 1:1, so it is
  // re-applied. The operations view keeps the terrain at true scale.
  function applyRelief() {
    if (!map.getTerrain?.()) return;
    if (!relief) {
      // Back to true scale, for example after switching to the operations view.
      if (map.getTerrain().exaggeration === RELIEF) { map.setTerrain({source: 'terrain-dem', exaggeration: 1}); $('terrain-note').textContent = '3D-Gelände · Höhenmaßstab 1:1 · Höhenmodell, keine Liveaufnahme.'; }
      return;
    }
    if (map.getTerrain().exaggeration !== RELIEF) map.setTerrain({source: 'terrain-dem', exaggeration: RELIEF});
    $('terrain-note').textContent = `Brandansicht: Geländehöhen ${RELIEF}-fach überhöht (nur Darstellung). Flächen- und Entfernungsangaben bleiben unverändert.`;
  }
  // Forces for the third reading, from the form; null when switched off. Invalid entries count as none.
  function readForces() {
    if (!$('spread-suppress')?.checked) return null;
    const value = (id, low, high) => { const number = Number($(id).value); return Number.isFinite(number) ? clamp(Math.round(number), low, high) : 0; };
    return {groups: [{kind: 'engine', count: value('spread-engines1', 0, 50), atMin: value('spread-engines1-at', 0, 720)}, {kind: 'engine', count: value('spread-engines2', 0, 100), atMin: value('spread-engines2-at', 0, 720)}, {kind: 'crew', count: value('spread-crews', 0, 50), atMin: value('spread-crews-at', 0, 720)}]};
  }
  async function run(options = {}) {
    if (!source) return;
    if (source.live) { source.startMs = Date.now(); describeSource(); }
    const id = ++runId, settings = {horizon: Number($('spread-horizon').value), fuel: $('spread-fuel').value, weather: $('spread-weather').value, crops: $('spread-crops').value, forest: $('spread-forest').value, lines: drawing.lines.map(line => ({...line, points: line.points.map(point => [...point])})), forces: readForces()};
    $('spread-run').disabled = true; busy = true; result = null; renderResult(); drawMap();
    try {
      const outcome = await compute({...source}, settings, id);
      if (id !== runId || !outcome) return;
      result = outcome; drawing.changed = false; status(`Modellrechnung vom ${clock(Date.now())}. Zeigt eine mögliche Ausbreitung ohne Brandbekämpfung${outcome.lines.length ? ' außer den eingezeichneten Sperrlinien' : ''}, keine beobachtete Feuerfront.`);
      renderResult(); drawMap();
      if (!options.quiet) frameMap($('map-dimension').value === '3d');
    } catch (error) {
      if (id === runId) status(`Berechnung nicht möglich: ${error.shown ? error.message : 'unerwarteter Fehler bei Daten oder Berechnung'}.`);
    } finally { if (id === runId) { $('spread-run').disabled = !source; busy = false; } }
  }
  function setSource(next, start) {
    source = next; result = null; runId++;
    describeSource(); renderResult(); drawMap(); status('');
    $('spread-run').disabled = false; $('spread-clear').disabled = false;
    // start: true scrolls to the panel and frames the map; 'map' only frames; 'background' leaves the view alone.
    if (start === true) $('spread').scrollIntoView({behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest'});
    if (start) run({quiet: start === 'background'});
  }
  // Observations older than a day cannot anchor a forecast; the run then starts now.
  function startTime(observed) {
    const time = Date.parse(observed), now = Date.now();
    return Number.isFinite(time) && now - time < 24 * 3600000 && time <= now ? {startMs: time} : {startMs: now, note: Number.isFinite(time) ? 'Beobachtung älter als 24 Std., Rechnung startet jetzt' : undefined};
  }
  function offerObservation(container, observation) {
    const button = element('button', 'spread-offer', 'Ausbreitung von hier modellieren'); button.type = 'button';
    button.onclick = () => setSource(observationSource(observation), true);
    container.append(button);
  }
  function observationSource(observation) {
    const dimensions = [observation.scan_km, observation.track_km].map(Number), supplied = dimensions.every(v => Number.isFinite(v) && v > 0 && v <= 10);
    const radiusM = supplied ? Math.hypot(...dimensions) * 500 : String(observation.sensor).toUpperCase().includes('VIIRS') ? 375 : 1000;
    const observed = observation.acquired_at || String(observation.detected_at).replace(' UTC', 'Z').replace(' ', 'T');
    return {lat: Number(observation.latitude), lon: Number(observation.longitude), radiusM, key: observation.id || `${observation.latitude}|${observation.longitude}|${observation.detected_at}`, label: `Wärmehinweis ${observation.satellite || ''} (Sensorumfeld ${Math.round(radiusM)} m, ungeprüft)`, ...startTime(observed)};
  }
  // ---- automatic mode -------------------------------------------------------------------------
  // With "Automatisch" on, selecting a thermal observation models it at once, and after each feed
  // update the most significant observation outside industrial context is modelled in the background
  // unless the user has chosen a start themselves.
  function observationSelected(observation) {
    if (!$('spread-auto').checked || window.IgnisZones.industrial(observation)) return;
    const next = observationSource(observation);
    if (source?.key === next.key && (result || busy)) return;
    setSource(next, 'map');
  }
  function observationsUpdated(observations) {
    if (!$('spread-auto').checked || (source && !source.auto)) return;
    const pick = window.IgnisVerification.mostSignificant(observations || []);
    if (!pick) { if (source?.auto) clear(); return; }
    const next = {...observationSource(pick), auto: true};
    if (source?.key === next.key && (result || busy)) return;
    next.label = `automatisch gewählt · ${next.label}`;
    setSource(next, 'background');
  }
  function clear() { source = null; result = null; runId++; busy = false; describeSource(); renderResult(); drawMap(); status(''); $('spread-run').disabled = true; $('spread-clear').disabled = true; }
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
    if (drawing.active) setDrawing(false);
    picking = !picking;
    $('spread-pick').textContent = picking ? 'Jetzt in die Karte klicken … (Abbrechen)' : 'Zündpunkt auf Karte setzen';
    map.getCanvas().style.cursor = picking ? 'crosshair' : '';
    if (picking) $('map').scrollIntoView({behavior: reducedMotion ? 'auto' : 'smooth', block: 'center'});
  };
  if (typeof map !== 'undefined' && map) {
    map.on('click', event => {
      if (drawing.active) { drawing.current.points.push([Math.round(event.lngLat.lng * 1e6) / 1e6, Math.round(event.lngLat.lat * 1e6) / 1e6]); linesChanged(); return; }
      if (!picking) return;
      picking = false; $('spread-pick').textContent = 'Zündpunkt auf Karte setzen'; map.getCanvas().style.cursor = '';
      setSource({lat: event.lngLat.lat, lon: event.lngLat.lng, radiusM: 0, live: true, label: 'angenommener Zündpunkt', startMs: Date.now()}, false);
      status('Zündpunkt gesetzt. „Berechnen“ startet die Modellrechnung.');
    });
    // A basemap or terrain switch replaces the style and drops the model layers: put them back.
    for (const event of ['styledata', 'idle']) map.on(event, () => { if (!map.getSource('spread-base') && (source || result)) drawMap(); applyRelief(); });
    map.on('sourcedata', event => { if (event.sourceId === 'terrain-dem' && event.isSourceLoaded) applyRelief(); });
    for (const event of ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart']) map.on(event, change => { if (change.originalEvent) orbit = null; });
    map.on('rotate', () => { if (live.clock) renderLive(); }); // keeps the wind arrow pointing true
  }
  if (typeof map !== 'undefined' && map) map.on('dblclick', event => { if (drawing.active) { event.preventDefault(); setDrawing(false); } });
  $('spread-draw').onclick = () => setDrawing(!drawing.active);
  $('spread-draw-undo').onclick = () => { drawing.lines.pop(); drawing.changed = true; linesChanged(); };
  $('spread-draw-clear').onclick = () => { drawing.lines.length = 0; drawing.changed = true; linesChanged(); };
  $('spread-line-width').onchange = () => { if (drawing.current) drawing.current.widthM = Number($('spread-line-width').value); linesChanged(); };
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && drawing.active) { drawing.current = null; setDrawing(false); } });
  $('spread-run').onclick = () => run();
  $('spread-clear').onclick = clear;
  $('spread-play').onclick = play;
  $('spread-time').oninput = () => { stop(); if (result) setTime(Number($('spread-time').value)); };
  $('spread-3d').onclick = toggle3d;
  const label3d = () => { $('spread-3d').textContent = $('map-dimension').value === '3d' ? '2D-Ansicht' : '3D-Ansicht'; };
  $('map-dimension').addEventListener('change', () => { if ($('map-dimension').value !== '3d') relief = false; label3d(); legend(); });
  $('spread-view').onchange = () => {
    stop(); orbit = null;
    relief = $('map-dimension').value === '3d' && view() !== 'ops';
    applyRelief(); syncEffects(); legend(); drawMap();
  };
  try { $('spread-auto').checked = localStorage.getItem('ignis-spread-auto') !== '0'; } catch { /* storage unavailable: keep the default */ }
  $('spread-auto').onchange = () => { try { localStorage.setItem('ignis-spread-auto', $('spread-auto').checked ? '1' : '0'); } catch { /* not persisted */ } };
  $('show-spread').onchange = () => { stop(); drawMap(); legend(); syncEffects(); };
  $('spread-weather').onchange = () => { $('spread-custom').hidden = $('spread-weather').value !== 'custom'; };
  $('spread-export').onclick = () => {
    if (!result) return;
    const shared = {model: 'Ignis Ausbreitungsmodell (Rothermel-Bodenfeuer, Minimum-Travel-Time)', validated: false, observation: false, unsuppressed: !result.lines.length, containment_lines: result.lines.length, start: new Date(result.startMs).toISOString(), origin: result.origin.label, weather: result.settings.weather === 'custom' ? 'custom scenario' : 'DWD ICON via Open-Meteo', land_cover: `OpenStreetMap via OpenFreeMap${result.coverDate ? ' ' + result.coverDate : ''}`, computed_at: new Date(result.computedAt).toISOString()};
    const features = result.thresholds.flatMap(threshold => ['base', 'worst'].filter(key => threshold[key].polygons.length).map(key => multi(threshold[key].polygons, {...shared, scenario: key === 'base' ? 'Basis (Prognosewind)' : 'ungünstig', hours_after_start: threshold.hours, area_ha: Math.round(threshold[key].areaHa * 10) / 10, reach_m: Math.round(threshold[key].reachM)})));
    for (const line of result.lines) features.push({type: 'Feature', geometry: {type: 'LineString', coordinates: line.points}, properties: {kind: 'Sperrlinie (Annahme des Nutzers)', width_m: line.widthM}});
    if (result.suppressed?.polygons.length) features.push(multi(result.suppressed.polygons, {...shared, scenario: 'Basis mit Brandbekämpfung (Modell, Linienbau nach NWCG PMS 410-1)', contained_minutes_after_start: result.suppressed.containedMin, area_ha: Math.round(result.suppressed.areaHa * 10) / 10, forces: result.suppressed.plan.groups.filter(group => group.count > 0)}));
    for (const item of result.spots) features.push({type: 'Feature', geometry: {type: 'Point', coordinates: [Math.round(item.lon * 1e6) / 1e6, Math.round(item.lat * 1e6) / 1e6]}, properties: {...shared, kind: item.crown ? 'Flugfeuer aus Kronenfeuer (Modell, ungünstiges Szenario)' : 'Flugfeuer (Modell, ungünstiges Szenario)', minutes_after_start: Math.round(item.minutes)}});
    save(JSON.stringify(collection(features), null, 2), 'application/geo+json', 'ignis-ausbreitungsmodell.geojson');
  };
  function save(text, type, name) {
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([text], {type}));
    link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  // ---- situation report: one self-contained, printable HTML file with every label of the run --------
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[character]);
  // The map as a picture, read in the frame it is drawn (the WebGL canvas keeps no copy afterwards).
  function mapPicture() {
    return new Promise(resolve => {
      if (typeof map === 'undefined' || !map) { resolve(null); return; }
      const timer = setTimeout(() => resolve(null), 1500);
      map.once('render', () => { clearTimeout(timer); try { resolve(map.getCanvas().toDataURL('image/jpeg', .85)); } catch { resolve(null); } });
      map.triggerRepaint();
    });
  }
  function reportHtml(outcome, picture, feed) {
    const {runs, settings, thresholds} = outcome, minutes = at ?? outcome.horizonMin, time = value => `${hhmm(outcome.startMs + value * 60000)} Uhr`;
    const cells = value => value > outcome.horizonMin ? 'nicht im Zeitraum' : time(value);
    const rows = list => list.map(cellsOf => `<tr>${cellsOf.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
    const facts = [...$('spread-result').querySelectorAll('.spread-facts dt')].map(dt => [dt.textContent, dt.nextElementSibling?.textContent || '']);
    const notes = [...$('spread-result').querySelectorAll('.spread-warning, .spread-note')].map(node => node.textContent);
    return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Ignis · Lagebericht Ausbreitungsmodell · ${escapeHtml(clock(outcome.computedAt))}</title>
<style>body{font:13px/1.5 system-ui,sans-serif;color:#1d2b23;max-width:900px;margin:24px auto;padding:0 16px}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:20px 0 6px}.label{display:inline-block;background:#fff0db;color:#7a3d10;border:1px solid #e3c6ab;border-radius:5px;padding:3px 8px;font-weight:600;margin:2px 4px 2px 0}.warn{background:#fff7ed;border:1px solid #e3c6ab;border-radius:6px;padding:8px 10px;margin:8px 0}table{border-collapse:collapse;width:100%;margin:6px 0}td,th{border-bottom:1px solid #dde3d8;padding:5px 8px 5px 0;text-align:left;vertical-align:top}th{font-size:11px;color:#5c6b61}img{max-width:100%;border:1px solid #ccd5c8;border-radius:6px}dl{display:grid;grid-template-columns:220px 1fr;gap:4px 14px}dt{color:#5c6b61}dd{margin:0}button{font:inherit;padding:6px 12px;margin:8px 0}@media print{button{display:none}body{margin:0;max-width:none}}</style></head><body>
<button type="button" onclick="window.print()">Drucken</button>
<h1>Ignis · Lagebericht Ausbreitungsmodell</h1>
<p><span class="label">Modellrechnung · nicht validiert</span><span class="label">keine Beobachtung</span><span class="label">${outcome.lines.length ? `ohne Brandbekämpfung außer ${outcome.lines.length === 1 ? 'einer eingezeichneten Sperrlinie' : outcome.lines.length + ' eingezeichneten Sperrlinien'}` : 'ohne Brandbekämpfung'}</span><span class="label">Feldpilot · keine Einsatzfreigabe</span></p>
<p class="warn">Bei Feuer oder Rauch: Notruf 112. Diese Rechnung ersetzt weder Erkundung noch Einsatzleitung. Ein Satelliten-Wärmehinweis ist kein bestätigter Brand.</p>
<dl><dt>Berechnet</dt><dd>${escapeHtml(clock(outcome.computedAt))}</dd><dt>Start</dt><dd>${escapeHtml(`${outcome.origin.label} · ${outcome.origin.lat.toFixed(5)}, ${outcome.origin.lon.toFixed(5)} · ab ${clock(outcome.startMs)}`)}</dd><dt>Zeitraum</dt><dd>${settings.horizon} Std. · Stand im Bericht: +${escapeHtml(span(minutes))} Std.</dd><dt>Satellitendaten</dt><dd>${escapeHtml(feed)}</dd></dl>
${picture ? `<h2>Karte zum Zeitpunkt des Berichts</h2><img alt="Kartenausschnitt mit Modellrechnung" src="${picture}">` : '<p>Kein Kartenbild verfügbar.</p>'}
<h2>Ergebnis</h2><p>${escapeHtml($('spread-result').querySelector('.spread-headline')?.textContent)}</p>
<table><thead><tr><th>Zeit nach Start</th><th>Basis · Prognosewind</th><th>Ungünstig</th>${outcome.suppressed ? '<th>Basis mit Brandbekämpfung (Modell)</th>' : ''}</tr></thead><tbody>${rows(thresholds.map((threshold, k) => [`+${threshold.hours} Std. · ${clock(outcome.startMs + threshold.hours * 3600000)}`, `${number.format(threshold.base.areaHa)} ha`, `${number.format(threshold.worst.areaHa)} ha`, ...(outcome.suppressed ? [`${number.format(outcome.suppressed.areas[k])} ha`] : [])]))}</tbody></table>
${outcome.events.length ? `<h2>Schlüsselmomente (Modell)</h2><table><tbody>${rows(outcome.events.map(event => [time(event.minutes), event.text]))}</tbody></table>` : ''}
${outcome.targets.length ? `<h2>Früheste Modellankunft an Orten und Verkehrslinien</h2><table><thead><tr><th>Ort / Linie</th><th>Basis</th><th>Ungünstig</th></tr></thead><tbody>${rows(outcome.targets.map(item => [item.name, cells(item.base), cells(item.worst)]))}</tbody></table>` : ''}
<h2>Annahmen und Daten</h2><dl>${facts.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>
${notes.map(text => `<p class="warn">${escapeHtml(text)}</p>`).join('')}
<h2>Grenzen</h2><p>Rothermel-Bodenfeuer mit Standard-Brennstoffmodellen, stündliches Wetter, heutige Landbedeckung. Die Nachrechnung vergangener Brände (validation/hindcast im Repository) ist keine Validierung. Flugfeuer nur im ungünstigen Szenario (über Lücken, aus brennenden Kronen auch vor die Front); Brandbekämpfung als eingezeichnete Sperrlinien und als getrennte dritte Lesart mit Linienbau nach US-Leistungswerten; Bewuchs aus Satelliten-Grünwerten der Umgebung, nicht vor Ort erhoben; Gewitterböen, lokale Winde, Totholz, Munitionsbelastung und Bodenfeuer fehlen. Quelle und Methode: https://github.com/kletterrn/Ignis</p>
</body></html>`;
  }
  $('spread-report').onclick = async () => {
    if (!result) return;
    const outcome = result, picture = await mapPicture(), feed = `${$('connection-label')?.textContent || ''} · ${$('checked-at')?.textContent || ''}`;
    if (outcome !== result) return;
    const stamp = new Date(outcome.computedAt).toISOString().slice(0, 16).replace(/[-:T]/g, '');
    save(reportHtml(outcome, picture, feed), 'text/html', `ignis-lagebericht-${stamp}.html`);
    status('Lagebericht gespeichert (HTML-Datei). Öffnen und „Drucken“ wählen; alle Kennzeichnungen der Rechnung sind enthalten.');
  };
  describeSource();
  window.IgnisForecast = {offerObservation, offerPerimeter, observationSelected, observationsUpdated};
})();
