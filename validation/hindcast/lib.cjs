/* Hindcast harness: runs the dashboard's own spread-model code (static/firemodel.js, spread.js,
   landcover.js, scenarios.js) in Node for a past fire and compares the result with the mapped
   burn scar. Inputs: reanalysis weather (Open-Meteo archive), Terrarium elevation tiles,
   OpenFreeMap land cover (today's map, not the map of the fire year) and EFFIS burnt-area
   perimeters. See README.md in this folder for what the comparison can and cannot show. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const fire = require('../../static/firemodel.js');
const spread = require('../../static/spread.js');
const landcover = require('../../static/landcover.js');
const scenarios = require('../../static/scenarios.js');

const ROOT = path.resolve(__dirname, '..', '..');
const CACHE = process.env.IGNIS_HINDCAST_CACHE || path.join(ROOT, 'data', 'hindcast-cache');
const INPUTS = process.env.IGNIS_HINDCAST_INPUTS || path.join(__dirname, 'inputs');
const RAD = Math.PI / 180, HOUR = 3600000;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const OFFLINE = process.env.IGNIS_HINDCAST_OFFLINE === '1';

// ---- downloads, cached on disk ----------------------------------------------------------------
async function download(url, binary) {
  if (OFFLINE) throw new Error('Offline and not cached: ' + url);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(90000)});
      if (response.status === 204 || response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return binary ? Buffer.from(await response.arrayBuffer()) : await response.text();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
}
// Empty files mark tiles the provider does not have (HTTP 204 / 404).
async function cachedFile(file, url, binary) {
  if (fs.existsSync(file)) return binary ? fs.readFileSync(file) : fs.readFileSync(file, 'utf8');
  const body = await download(url, binary);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  // Written under another name first, so a second process reading the cache never sees half a file.
  const part = `${file}.${process.pid}.part`;
  fs.writeFileSync(part, body ?? '');
  fs.renameSync(part, file);
  return body ?? (binary ? Buffer.alloc(0) : '');
}

// ---- PNG reader: 8-bit RGB / RGBA (Terrarium elevation) and 8-bit palette (GIBS NDVI), not interlaced ----
function decodePng(buffer) {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error('Not a PNG file');
  let offset = 8, width = 0, height = 0, channels = 0, palette = null, alpha = null;
  const parts = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset), type = buffer.toString('latin1', offset + 4, offset + 8), data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      if (data[8] !== 8 || ![2, 3, 6].includes(data[9]) || data[12] !== 0) throw new Error('Unsupported PNG layout');
      channels = data[9] === 2 ? 3 : data[9] === 6 ? 4 : 1;
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') alpha = data;
    else if (type === 'IDAT') parts.push(data);
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), stride = width * channels, pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = y * (stride + 1) + 1, out = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[out + x - channels] : 0, up = y ? pixels[out + x - stride] : 0, corner = y && x >= channels ? pixels[out + x - stride - channels] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) { const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); predicted = a <= b && a <= c ? left : b <= c ? up : corner; }
      pixels[out + x] = (raw[line + x] + predicted) & 255;
    }
  }
  if (channels !== 1) return {width, height, channels, pixels};
  // Palette image → RGBA.
  if (!palette) throw new Error('Palette PNG without palette');
  const rgba = new Uint8Array(width * height * 4);
  for (let k = 0; k < width * height; k++) { const index = pixels[k]; rgba.set([palette[3 * index], palette[3 * index + 1], palette[3 * index + 2], alpha && index < alpha.length ? alpha[index] : 255], 4 * k); }
  return {width, height, channels: 4, pixels: rgba};
}
const tileXY = (lon, lat, zoom) => { const k = 2 ** zoom, r = lat * RAD; return [(lon + 180) / 360 * k, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * k]; };
const elevationTiles = new Map();
// Same tile choice and nearest-pixel sampling as loadElevation in static/forecast.js.
async function loadElevation(grid) {
  const [west, south, east, north] = grid.bounds();
  let zoom = clamp(Math.ceil(Math.log2(156543.03 * Math.cos(grid.lat * RAD) / grid.cell)), 8, 13), range;
  for (;; zoom--) {
    const [x0, y0] = tileXY(west, north, zoom), [x1, y1] = tileXY(east, south, zoom);
    range = [Math.floor(x0), Math.floor(y0), Math.floor(x1), Math.floor(y1)];
    if ((range[2] - range[0] + 1) * (range[3] - range[1] + 1) <= 30 || zoom === 8) break;
  }
  const tile = async (x, y) => {
    const key = `${zoom}/${x}/${y}`;
    if (!elevationTiles.has(key)) elevationTiles.set(key, decodePng(await cachedFile(path.join(CACHE, 'terrarium', zoom + '', x + '', y + '.png'), `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${key}.png`, true)));
    return elevationTiles.get(key);
  };
  for (let x = range[0]; x <= range[2]; x++) for (let y = range[1]; y <= range[3]; y++) await tile(x, y);
  const elevation = new Float32Array(grid.size);
  for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
    const [lon, lat] = grid.lonLat(i, j), [x, y] = tileXY(lon, lat, zoom), tx = Math.floor(x), ty = Math.floor(y), data = await tile(tx, ty);
    const offset = (Math.min(255, Math.floor((y - ty) * 256)) * 256 + Math.min(255, Math.floor((x - tx) * 256))) * data.channels;
    elevation[j * grid.nx + i] = data.pixels[offset] * 256 + data.pixels[offset + 1] + data.pixels[offset + 2] / 256 - 32768;
  }
  return elevation;
}

// ---- land cover: OpenFreeMap vector tiles, as in the browser -----------------------------------
// The tile set is dated; the first run stores its address so later runs use the same map version.
async function coverTemplate() {
  const file = path.join(CACHE, 'openfreemap', 'template.txt');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const url = JSON.parse(await download('https://tiles.openfreemap.org/planet')).tiles?.[0];
  if (typeof url !== 'string' || !url.startsWith('https://tiles.openfreemap.org/')) throw new Error('Unexpected OpenFreeMap tile address');
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, url);
  return url;
}
const coverTiles = new Map();
async function loadCover(grid) {
  const range = landcover.tileRange(grid.bounds()), url = await coverTemplate(), version = url.replace(/[^a-z0-9]+/gi, '_').slice(-60), parts = [];
  for (let x = range.x0; x <= range.x1; x++) for (let y = range.y0; y <= range.y1; y++) {
    const key = `${range.zoom}/${x}/${y}`;
    if (!coverTiles.has(key)) {
      const bytes = await cachedFile(path.join(CACHE, 'openfreemap', version, range.zoom + '', x + '', y + '.pbf'), url.replace('{z}', range.zoom).replace('{x}', x).replace('{y}', y), true);
      coverTiles.set(key, bytes.length ? landcover.tileCover(new Uint8Array(bytes), range.zoom, x, y) : {areas: [], places: [], routes: [], barriers: []});
    }
    parts.push(coverTiles.get(key));
  }
  return {areas: parts.flatMap(part => part.areas).sort((a, b) => a.rank - b.rank), places: parts.flatMap(part => part.places), routes: parts.flatMap(part => part.routes), barriers: parts.flatMap(part => part.barriers)};
}

// ---- forest type: CORINE Land Cover 5 ha (2018) from the BKG WMS, as in the browser -------------
async function loadForestType(grid) {
  const size = Math.min(1024, Math.max(64, grid.nx)), url = landcover.forestTypeUrl(grid, size);
  const key = url.replace(/^.*BBOX=/, '').replace(/[^0-9.,]+/g, '_').replace(/[.,]/g, '_');
  const image = decodePng(await cachedFile(path.join(CACHE, 'clc5', key + '.png'), url, true));
  if (image.width !== size || image.height !== size) throw new Error('Unexpected forest-type picture');
  return landcover.forestTypeGrid(grid, image.pixels, size, image.channels);
}

// ---- vegetation: relative greenness from NASA GIBS MODIS NDVI composites, as in the browser ----------
// The composite used ended before the start day (PROTOCOL.md). The result is kept in inputs/ so a rerun
// does not depend on the provider.
const vegetation = require('../../static/vegetation.js');
async function loadVegetation(fireCase, startMs, origin) {
  const file = path.join(INPUTS, `vegetation-${fireCase.id}.json`);
  if (fs.existsSync(file)) { const stored = JSON.parse(fs.readFileSync(file, 'utf8')); if (stored.startUtc === new Date(startMs).toISOString() && stored.at.lon === origin.lon && stored.at.lat === origin.lat) return stored.result; }
  const loadTile = async url => {
    const key = url.replace(/^.*\/best\//, '').replace(/[^A-Za-z0-9.]+/g, '_');
    const bytes = await cachedFile(path.join(CACHE, 'gibs', key), url, true);
    if (!bytes.length) return null;
    const image = decodePng(bytes);
    return {width: image.width, height: image.height, data: image.pixels};
  };
  const result = await vegetation.greenness(origin.lon, origin.lat, startMs, loadTile);
  fs.mkdirSync(INPUTS, {recursive: true});
  fs.writeFileSync(file, JSON.stringify({source: result.source + ' via NASA GIBS (https://gibs.earthdata.nasa.gov/); NASA open data', startUtc: new Date(startMs).toISOString(), at: {lon: origin.lon, lat: origin.lat}, result}, null, 1));
  return result;
}

// ---- weather: Open-Meteo historical archive (reanalysis), hourly, UTC ---------------------------
const day = ms => new Date(ms).toISOString().slice(0, 10);
async function loadWeather(fireCase, startMs, horizonHours) {
  const file = path.join(INPUTS, `weather-${fireCase.id}.json`);
  const from = day(startMs - 4 * 24 * HOUR), to = day(startMs + (horizonHours + 30) * HOUR);
  let data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (!data || data.requested.from > from || data.requested.to < to || data.requested.latitude !== fireCase.weatherAt[1] || data.requested.longitude !== fireCase.weatherAt[0]) {
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${fireCase.weatherAt[1]}&longitude=${fireCase.weatherAt[0]}&start_date=${from}&end_date=${to}&hourly=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m&timezone=UTC&wind_speed_unit=kmh`;
    const body = JSON.parse(await download(url));
    data = {source: 'Open-Meteo historical weather API (reanalysis; https://open-meteo.com/en/docs/historical-weather-api), CC BY 4.0', requested: {latitude: fireCase.weatherAt[1], longitude: fireCase.weatherAt[0], from, to}, gridPoint: {latitude: body.latitude, longitude: body.longitude, elevation: body.elevation}, hourly: body.hourly};
    fs.mkdirSync(INPUTS, {recursive: true});
    fs.writeFileSync(file, JSON.stringify(data));
  }
  const hourly = data.hourly;
  return hourly.time.map((time, k) => ({time: Date.parse(time + ':00Z'), temp: hourly.temperature_2m[k], humidity: hourly.relative_humidity_2m[k], rain: hourly.precipitation[k], wind: hourly.wind_speed_10m[k], windFrom: hourly.wind_direction_10m[k], gust: hourly.wind_gusts_10m?.[k]}));
}

// ---- dated satellite detections: NASA FIRMS yearly country files, which need no key -------------
// MODIS (Terra, Aqua; about 1 km pixels) and VIIRS S-NPP (375 m). NOAA-20 is not in the country files.
// The subset near a fire is kept in inputs/ so the comparison can be repeated without the download.
const FIRMS_PRODUCTS = [{id: 'modis', name: 'MODIS', radiusM: 500}, {id: 'viirs-snpp', name: 'VIIRS S-NPP', radiusM: 200}];
async function loadDetections(fireCase, rings) {
  const file = path.join(INPUTS, `detections-${fireCase.id}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const startMs = Date.parse(fireCase.startUtc), year = new Date(startMs).getUTCFullYear(), country = fireCase.country || 'Germany';
  const lons = rings.flat().map(point => point[0]), lats = rings.flat().map(point => point[1]);
  const box = [Math.min(...lons) - .03, Math.min(...lats) - .02, Math.max(...lons) + .03, Math.max(...lats) + .02], from = startMs - 3 * 24 * HOUR, to = startMs + 3 * 24 * HOUR;
  const detections = [];
  for (const product of FIRMS_PRODUCTS) {
    const name = `${product.id}_${year}_${country}.csv`, text = await cachedFile(path.join(CACHE, 'firms', name), `https://firms.modaps.eosdis.nasa.gov/data/country/${product.id}/${year}/${name}`);
    if (!text.trim()) continue; // no file for this country and year
    const [header, ...rows] = text.trim().split(/\r?\n/), columns = header.split(','), at = key => columns.indexOf(key);
    for (const row of rows) {
      const cells = row.split(','), lat = Number(cells[at('latitude')]), lon = Number(cells[at('longitude')]), clock = cells[at('acq_time')].padStart(4, '0');
      const time = Date.parse(`${cells[at('acq_date')]}T${clock.slice(0, 2)}:${clock.slice(2)}:00Z`);
      if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3] || time < from || time > to) continue;
      detections.push({lat, lon, time: new Date(time).toISOString(), product: product.id, confidence: cells[at('confidence')], frp: Number(cells[at('frp')])});
    }
  }
  const output = {source: 'NASA FIRMS, yearly country archive files (https://firms.modaps.eosdis.nasa.gov/country/), MODIS Collection 6.1 and VIIRS S-NPP 375 m; NASA open data, please cite FIRMS', box, detections: detections.sort((a, b) => a.time.localeCompare(b.time))};
  fs.mkdirSync(INPUTS, {recursive: true});
  fs.writeFileSync(file, JSON.stringify(output));
  return output;
}
// Overpasses that saw the fire: detections on or within 500 m of the scar, grouped by overpass time.
function overpasses(reference, data, startMs) {
  const {grid, scar} = reference, reach = Math.ceil(500 / grid.cell), passes = new Map();
  for (const item of data.detections) {
    const ci = Math.round(grid.col(item.lon)), cj = Math.round(grid.row(item.lat));
    let near = false;
    for (let j = Math.max(0, cj - reach); j <= Math.min(grid.ny - 1, cj + reach) && !near; j++) for (let i = Math.max(0, ci - reach); i <= Math.min(grid.nx - 1, ci + reach); i++) if (scar[j * grid.nx + i] && Math.hypot(i - ci, j - cj) <= reach) { near = true; break; }
    if (!near) continue;
    const key = item.time + '|' + item.product;
    if (!passes.has(key)) passes.set(key, {time: item.time, product: item.product, hours: Math.round((Date.parse(item.time) - startMs) / 360000) / 10, points: []});
    passes.get(key).points.push(item);
  }
  return [...passes.values()].sort((a, b) => a.time.localeCompare(b.time));
}
// For one overpass: share of its detections the run has reached by then, and the median lag (h) of the
// model behind the observation (positive: the model arrives later; null when the model never arrives).
function timing(run, pass) {
  const radius = FIRMS_PRODUCTS.find(product => product.id === pass.product).radiusM, minutes = pass.hours * 60;
  const arrivals = pass.points.map(point => spread.earliestNear(run.grid, run.arrival, point.lon, point.lat, radius)).sort((a, b) => a - b);
  const median = arrivals[Math.floor((arrivals.length - 1) / 2)];
  return {reachedShare: Math.round(arrivals.filter(value => value <= minutes).length / arrivals.length * 100) / 100, medianLagHours: Number.isFinite(median) ? Math.round((median - minutes) / 6) / 10 : null};
}

// ---- burn scar: EFFIS burnt-area perimeters ----------------------------------------------------
async function loadPerimeter(fireCase) {
  const file = path.join(INPUTS, `perimeter-${fireCase.id}.geojson`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  // US fires carry a WFIGS perimeter, written to inputs/ by collect/build.py; only EFFIS scars are fetched here.
  if (!fireCase.effis) throw new Error(`No stored perimeter for ${fireCase.id} (${fireCase.perimeterSource || 'no source'}); run collect/build.py`);
  const [lon, lat] = fireCase.effis.near, box = [lon - .35, lat - .25, lon + .35, lat + .25].map(v => v.toFixed(4)).join(',');
  const layer = fireCase.effis.layer || `modis.ba.poly.${fireCase.effis.year}`, url = `https://maps.effis.emergency.copernicus.eu/effis?service=WFS&version=1.1.0&request=GetFeature&typename=ms:${layer}&bbox=${box}&outputFormat=geojson`;
  const body = JSON.parse(await cachedFile(path.join(CACHE, 'effis', `${layer}_${box.replace(/[^0-9]+/g, '_')}.json`), url));
  const features = body.features.filter(feature => fireCase.effis.ids.includes(String(feature.properties.id)));
  if (features.length !== fireCase.effis.ids.length) throw new Error(`EFFIS perimeter not found for ${fireCase.id}`);
  const keep = ['id', 'FIREDATE', 'FINALDATE', 'LASTUPDATE', 'COUNTRY', 'PROVINCE', 'COMMUNE', 'AREA_HA', 'BROADLEA', 'CONIFER', 'MIXED', 'TRANSIT', 'OTHERNATLC', 'AGRIAREAS'];
  const collection = {type: 'FeatureCollection', source: `EFFIS burnt areas, layer ${layer} (© European Union, European Forest Fire Information System; https://forest-fire.emergency.copernicus.eu/)`,
    features: features.map(feature => ({type: 'Feature', properties: Object.fromEntries(keep.filter(key => key in feature.properties).map(key => [key, feature.properties[key]])), geometry: feature.geometry}))};
  fs.mkdirSync(INPUTS, {recursive: true});
  fs.writeFileSync(file, JSON.stringify(collection));
  return collection;
}
// All rings of a FeatureCollection of polygons (outer rings and holes; even-odd fill handles both).
function ringsOf(collection) {
  return collection.features.flatMap(feature => feature.geometry.type === 'Polygon' ? feature.geometry.coordinates : feature.geometry.coordinates.flat());
}

// ---- comparison --------------------------------------------------------------------------------
const bearingOf = (dx, dy) => (Math.atan2(dx, dy) / RAD + 360) % 360;
const turn = (a, b) => Math.abs((a - b + 540) % 360 - 180);
// Speed-weighted mean wind over the first hours: the direction the air moved towards, degrees.
function meanWindTo(series, startMs, hours) {
  let x = 0, y = 0;
  for (const sample of series) if (sample.time >= startMs - HOUR / 2 && sample.time < startMs + (hours - .5) * HOUR) { x += sample.wind * Math.sin((sample.windFrom + 180) * RAD); y += sample.wind * Math.cos((sample.windFrom + 180) * RAD); }
  return bearingOf(x, y);
}
// Where no start location is documented: the upwind end of the scar, i.e. the centre of the 3 % of
// scar cells lying farthest against the mean wind of the first six hours (the nearest of those cells
// to that centre, so the start always lies on the scar). `burnable(grid)` may return a mask of cells
// that can burn; mapped railway yards, roads or water inside the scar are then left out. This is an
// inference from the scar and the weather, it favours agreement in direction, and it is reported as such.
async function upwindEnd(rings, series, startMs, burnable) {
  const lons = rings.flat().map(point => point[0]), lats = rings.flat().map(point => point[1]);
  const lon = (Math.min(...lons) + Math.max(...lons)) / 2, lat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const half = Math.max((Math.max(...lons) - Math.min(...lons)) * 111195 * Math.cos(lat * RAD), (Math.max(...lats) - Math.min(...lats)) * 111195) / 2 + 100;
  const grid = spread.createGrid(lat, lon, half, 20), mask = new Uint8Array(grid.size);
  spread.rasterize(grid, mask, rings, 1);
  const usable = burnable ? await burnable(grid) : null, to = meanWindTo(series, startMs, 6) * RAD, cells = [];
  for (let k = 0; k < mask.length; k++) if (mask[k] && (!usable || usable[k])) { const i = k % grid.nx, j = (k - i) / grid.nx; cells.push([i * Math.sin(to) + j * Math.cos(to), i, j]); }
  if (!cells.length) throw new Error('The scar holds no cell that can burn');
  cells.sort((a, b) => a[0] - b[0]);
  const part = cells.slice(0, Math.max(1, Math.round(cells.length * .03)));
  const ci = part.reduce((sum, cell) => sum + cell[1], 0) / part.length, cj = part.reduce((sum, cell) => sum + cell[2], 0) / part.length;
  const nearest = part.reduce((best, cell) => Math.hypot(cell[1] - ci, cell[2] - cj) < Math.hypot(best[1] - ci, best[2] - cj) ? cell : best);
  const [originLon, originLat] = grid.lonLat(nearest[1], nearest[2]);
  return {lon: Math.round(originLon * 1e5) / 1e5, lat: Math.round(originLat * 1e5) / 1e5, windToDeg: Math.round(to / RAD)};
}
// Reference grid (25 m) around the start that holds the scar and every model grid of the case.
function referenceGrid(origin, rings, halves) {
  let far = 0;
  for (const [lon, lat] of rings.flat()) far = Math.max(far, Math.abs(lon - origin.lon) * 111195 * Math.cos(origin.lat * RAD), Math.abs(lat - origin.lat) * 111195);
  const grid = spread.createGrid(origin.lat, origin.lon, Math.max(far + 300, ...halves), 25), scar = new Uint8Array(grid.size);
  spread.rasterize(grid, scar, rings, 1);
  return {grid, scar};
}
// Modelled burned cells at `minutes`, resampled to the reference grid, against the scar.
function compare(reference, run, minutes, origin) {
  const {grid, scar} = reference, model = run.grid, oi = grid.col(origin.lon), oj = grid.row(origin.lat);
  let modelCells = 0, scarCells = 0, both = 0, mx = 0, my = 0, sx = 0, sy = 0, modelFar = 0, scarFar = 0;
  for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
    const index = j * grid.nx + i, [lon, lat] = grid.lonLat(i, j), ci = Math.round(model.col(lon)), cj = Math.round(model.row(lat));
    const burned = ci >= 0 && cj >= 0 && ci < model.nx && cj < model.ny && run.arrival[cj * model.nx + ci] <= minutes, mapped = scar[index] === 1;
    if (!burned && !mapped) continue;
    const distance = Math.hypot(i - oi, j - oj);
    if (burned) { modelCells++; mx += i - oi; my += j - oj; if (distance > modelFar) modelFar = distance; }
    if (mapped) { scarCells++; sx += i - oi; sy += j - oj; if (distance > scarFar) scarFar = distance; }
    if (burned && mapped) both++;
  }
  const ha = cells => cells * grid.cell * grid.cell / 10000, round = (value, digits = 2) => Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null;
  const modelBearing = modelCells ? bearingOf(mx, my) : null, scarBearing = scarCells ? bearingOf(sx, sy) : null;
  return {minutes, modelHa: round(ha(modelCells), 1), scarHa: round(ha(scarCells), 1), overlapHa: round(ha(both), 1),
    areaRatio: round(modelCells / scarCells), scarCovered: round(both / scarCells), modelInsideScar: modelCells ? round(both / modelCells) : null, iou: round(both / (modelCells + scarCells - both)),
    modelReachM: Math.round(modelFar * grid.cell), scarReachM: Math.round(scarFar * grid.cell),
    modelCentreBearing: modelBearing === null ? null : Math.round(modelBearing), scarCentreBearing: scarBearing === null ? null : Math.round(scarBearing),
    directionErrorDeg: modelBearing === null || scarBearing === null || Math.hypot(mx, my) / Math.max(1, modelCells) < 2 ? null : Math.round(turn(modelBearing, scarBearing))};
}
function areaAt(run, minutes) { let cells = 0; for (let k = 0; k < run.arrival.length; k++) if (run.arrival[k] <= minutes) cells++; return cells * run.grid.cell * run.grid.cell / 10000; }
// First model time (10-minute steps) at which the modelled area reaches `targetHa`; null if never within the horizon.
function timeToArea(run, targetHa, horizonMin) {
  for (let minutes = 10; minutes <= horizonMin; minutes += 10) if (areaAt(run, minutes) >= targetHa) return minutes;
  return null;
}

// ---- start time by rule (PROTOCOL.md) -----------------------------------------------------------
// The earlier of the documented outbreak and the first FIRMS detection on or within 500 m of the scar in
// the 24 hours before it. Returns the case with startUtc moved and the report times shifted so that they
// keep their clock time; startDocumentedUtc and startShiftMin record the change.
async function prepareCase(fireCase) {
  const documented = Date.parse(fireCase.startUtc), output = {...fireCase, startDocumentedUtc: fireCase.startUtc, startShiftMin: 0, startRule: 'documented outbreak'};
  if (fireCase.detections === false) return output;
  const rings = ringsOf(await loadPerimeter(fireCase)), data = await loadDetections(fireCase, rings);
  const lons = rings.flat().map(point => point[0]), lats = rings.flat().map(point => point[1]);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2, lon = (Math.min(...lons) + Math.max(...lons)) / 2;
  const half = Math.max((Math.max(...lons) - Math.min(...lons)) * 111195 * Math.cos(lat * RAD), (Math.max(...lats) - Math.min(...lats)) * 111195) / 2 + 800;
  const grid = spread.createGrid(lat, lon, half, 25), scar = new Uint8Array(grid.size);
  spread.rasterize(grid, scar, rings, 1);
  const reach = Math.ceil(500 / grid.cell);
  let earliest = documented, product = null;
  for (const item of data.detections) {
    const time = Date.parse(item.time);
    if (!(time < earliest && time >= documented - 24 * HOUR)) continue;
    const ci = Math.round(grid.col(item.lon)), cj = Math.round(grid.row(item.lat));
    let near = false;
    for (let j = Math.max(0, cj - reach); j <= Math.min(grid.ny - 1, cj + reach) && !near; j++) for (let i = Math.max(0, ci - reach); i <= Math.min(grid.nx - 1, ci + reach); i++) if (scar[j * grid.nx + i] && Math.hypot(i - ci, j - cj) <= reach) { near = true; break; }
    if (near) { earliest = time; product = item.product; }
  }
  if (earliest === documented) return output;
  const shiftH = (documented - earliest) / HOUR, round = value => Math.round(value * 100) / 100;
  return {...output, startUtc: new Date(earliest).toISOString(), startShiftMin: Math.round(shiftH * 60), startRule: `first ${product === 'modis' ? 'MODIS' : 'VIIRS'} detection on the scar, before the documented outbreak`,
    spreadHours: round(fireCase.spreadHours + shiftH), observations: (fireCase.observations || []).map(item => ({...item, hours: round(item.hours + shiftH), documentedHours: item.hours})),
    checkpoints: (fireCase.checkpoints || []).map(point => ({...point, minutesAfterStart: point.minutesAfterStart + Math.round(shiftH * 60)}))};
}

// ---- one fire ----------------------------------------------------------------------------------
/* fireCase: see fires.json. scenarioList: scenario definitions (static/scenarios.js format).
   Returns the inputs used and, per scenario, the comparison at each evaluation time. */
async function hindcast(fireCase, scenarioList, options = {}) {
  const horizon = options.horizonHours || fireCase.horizonHours || 12, horizonMin = horizon * 60, startMs = Date.parse(fireCase.startUtc);
  const perimeter = await loadPerimeter(fireCase), rings = ringsOf(perimeter), series = await loadWeather(fireCase, startMs, Math.max(horizon, 48));
  // Sensitivity only: wind, direction and gusts from a nearby DWD station (inputs/station-<id>.json, made by
  // station_wind.py) replace the reanalysis where the station has an hour; temperature and humidity stay.
  if (options.stationWind && fireCase.stationWind) {
    const station = new Map(JSON.parse(fs.readFileSync(path.join(INPUTS, fireCase.stationWind.file), 'utf8')).series.map(item => [Date.parse(item.time), item]));
    for (const sample of series) { const item = station.get(sample.time); if (item) Object.assign(sample, {wind: item.windKmh, windFrom: item.windFromDeg, gust: item.gustKmh ?? sample.gust}); }
  }
  const forest = fireCase.forest || 5, crops = scenarios.cropsBurn(fireCase.crops || 'auto', startMs);
  // Cells that can burn under the same land-cover rules as the model run (scenarioPass in static/scenarios.js).
  const burnable = async grid => { const classes = new Uint8Array(grid.size).fill(1); for (const area of (await loadCover(grid)).areas) spread.rasterize(grid, classes, area.lines, area.cover === 5 ? forest : area.cover); return classes.map(value => value !== 0 && (value !== 2 || crops) ? 1 : 0); };
  const origin = fireCase.ignition.lon !== undefined ? {lon: fireCase.ignition.lon, lat: fireCase.ignition.lat} : await upwindEnd(rings, series, startMs, burnable);
  origin.radiusM = fireCase.ignition.radiusM ?? 30;
  // Vegetation state from the composite that ended before the start day; none if the provider fails.
  let green = null;
  if (fireCase.vegetation !== false && options.vegetation !== false) { try { green = await loadVegetation(fireCase, startMs, origin); } catch (error) { if (OFFLINE) throw error; green = null; } }
  const hours = Object.fromEntries(scenarioList.map(scenario => [scenario.key, scenarios.scenarioHours(series, startMs, horizon, scenario, green)]));
  const fallbacks = [];
  const context = {origin, hours, horizonMin, forest, crops, fuel: 'auto', loadCover, loadElevation, loadForestType: fireCase.forestMap === false ? undefined : loadForestType, maxHalfM: options.maxHalfM,
    preFireForest: options.preFireForest !== false && startMs >= Date.UTC(2018, 0, 1),
    onFallback: (kind, error) => { if (options.strict !== false) throw error; fallbacks.push(kind); }};
  const runs = {};
  for (const scenario of scenarioList) runs[scenario.key] = await scenarios.scenarioRun(context, scenario);
  const reference = referenceGrid(origin, rings, Object.values(runs).map(run => run.half));
  const times = (options.evaluateHours || [1, 3, 6, 12]).filter(value => value <= horizon), scarHa = perimeter.features.reduce((sum, feature) => sum + Number(feature.properties.AREA_HA || 0), 0);
  const first = hours[scenarioList[0].key], weather = first.slice(0, -1).map(hour => hour.sample);
  const mean = key => Math.round(weather.reduce((sum, sample) => sum + sample[key], 0) / weather.length * 10) / 10;
  const result = {id: fireCase.id, name: fireCase.name, role: fireCase.role, startUtc: fireCase.startUtc, startDocumentedUtc: fireCase.startDocumentedUtc || fireCase.startUtc, startShiftMin: fireCase.startShiftMin || 0, startRule: fireCase.startRule || 'documented outbreak', horizonHours: horizon,
    ignition: {lon: origin.lon, lat: origin.lat, radiusM: origin.radiusM, basis: fireCase.ignition.lon !== undefined ? 'documented or chosen: ' + fireCase.ignition.basis : `inferred: upwind end of the burnable part of the scar for the mean wind of the first six hours (towards ${origin.windToDeg}°)`},
    scar: {effisHa: scarHa, officialHa: fireCase.officialHa ?? null, forestCountedAs: (fireCase.forestMap === false ? '' : 'CORINE 2018 type where mapped, otherwise ') + (forest === 5 ? 'conifer / mixed' : 'broadleaf')},
    weather: {windKmh: mean('wind'), gustKmh: mean('gust'), tempC: mean('temp'), humidity: mean('humidity'), rainMm: Math.round(weather.reduce((sum, sample) => sum + (sample.rain || 0), 0) * 10) / 10, windToDeg: Math.round(meanWindTo(series, startMs, Math.min(horizon, 12))), fineFuelMoistureStart: Math.round(first[0].moisture.d1 * 10) / 10},
    vegetation: green, preFireForest: context.preFireForest, fallbacks, scenarios: {}};
  // Dated satellite detections of the fire: overpasses within the run, and detections before the stated start.
  const detected = fireCase.detections === false ? null : await loadDetections(fireCase, rings), passes = detected ? overpasses(reference, detected, startMs) : [];
  const timed = passes.filter(pass => pass.hours > 0 && pass.hours <= horizon);
  result.detections = detected ? {overpassesInRun: timed.length, beforeStart: passes.filter(pass => pass.hours <= 0).map(pass => ({time: pass.time, product: pass.product, count: pass.points.length}))} : null;
  for (const scenario of scenarioList) {
    const run = runs[scenario.key], reach = timeToArea(run, scarHa, horizonMin);
    result.scenarios[scenario.key] = {gridCellM: run.grid.cell, gridKm: Math.round(run.grid.nx * run.grid.cell / 100) / 10, crownFire: run.crownFire, reachedEdge: run.reachedEdge, burnableIgnition: run.burnableIgnition > 0, forestTypedShare: run.forestShare === null ? null : Math.round(run.forestShare * 100) / 100, barriers: run.barrierCount, heldCrossings: run.held, spotFires: run.spots,
      headRateStartMPerMin: run.start ? Math.round(run.start.rosMPerMin * 100) / 100 : 0,
      minutesToScarArea: reach, atScarArea: reach ? compare(reference, run, reach, origin) : null,
      at: times.map(value => compare(reference, run, value * 60, origin)),
      progression: timed.map(pass => ({time: pass.time, product: pass.product, hours: pass.hours, count: pass.points.length, ...timing(run, pass)})),
      crownSpots: run.crownSpots,
      // Third reading for the base scenario: fire-fighting with the fixed standard response (scenarios.FORCES).
      suppressed: scenario.key === 'base' && options.suppression !== false ? (() => { const s = scenarios.suppressionRun(run, options.forces || scenarios.FORCES, horizonMin); return {containedMin: s.containedMin, builtM: s.builtM, at: times.map(value => ({minutes: value * 60, modelHa: Math.round(areaAt({grid: run.grid, arrival: s.arrival}, value * 60) * 10) / 10}))}; })() : null,
      checkpoints: (fireCase.checkpoints || []).map(point => { const minutes = spread.earliestNear(run.grid, run.arrival, point.lon, point.lat, point.radiusM || 200); return {name: point.name, observedMin: point.minutesAfterStart, modelMin: Number.isFinite(minutes) ? Math.round(minutes) : null}; })};
  }
  return {result, runs, reference, origin};
}

module.exports = {ROOT, CACHE, INPUTS, FIRMS_PRODUCTS, decodePng, loadVegetation, prepareCase, loadElevation, loadCover, loadForestType, loadDetections, overpasses, timing, loadWeather, loadPerimeter, ringsOf, meanWindTo, upwindEnd, referenceGrid, compare, areaAt, timeToArea, hindcast, fire, spread, scenarios};
