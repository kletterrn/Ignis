/* Minimum-travel-time fire growth on a terrain / land-cover grid (after Finney 2002).
   Unsuppressed model scenario: no spotting, no fire-fighting, no barriers narrower than a cell. */
(function(root) {
  'use strict';
  const fire = typeof module !== 'undefined' && module.exports ? require('./firemodel.js') : root.IgnisFireModel;
  const EARTH = 6371008.8, RAD = Math.PI / 180;
  const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]]
    .map(([dx, dy]) => ({dx, dy, length: Math.hypot(dx, dy), bearing: Math.atan2(dx, dy)}));

  // Local metric grid centred on (lat, lon): column i runs west→east, row j south→north.
  function createGrid(lat, lon, halfSizeM, cellM) {
    if (!(Math.abs(lat) < 85 && Math.abs(lon) <= 180 && halfSizeM > 0 && cellM > 0)) throw new Error('Invalid grid definition');
    const n = Math.max(8, 2 * Math.ceil(halfSizeM / cellM) + 1), kx = EARTH * Math.cos(lat * RAD) * RAD, ky = EARTH * RAD;
    const grid = {lat, lon, cell: cellM, nx: n, ny: n, size: n * n};
    grid.col = longitude => (longitude - lon) * kx / cellM + (n - 1) / 2;
    grid.row = latitude => (latitude - lat) * ky / cellM + (n - 1) / 2;
    grid.lonLat = (col, row) => [lon + (col - (n - 1) / 2) * cellM / kx, lat + (row - (n - 1) / 2) * cellM / ky];
    grid.bounds = () => { const [w, s] = grid.lonLat(-.5, -.5), [e, north] = grid.lonLat(n - .5, n - .5); return [w, s, e, north]; };
    return grid;
  }
  // Even-odd scanline fill of one (multi)polygon. `lines` are [lon, lat] sequences whose segments
  // together form closed rings (closed rings repeat their first point; multipolygon member ways
  // may be passed unjoined). Holes are simply further rings.
  function rasterize(grid, target, lines, value) {
    const rows = new Map();
    for (const line of lines) {
      for (let k = 0; k + 1 < line.length; k++) {
        const a = line[k], b = line[k + 1];
        const ax = grid.col(a[0]), ay = grid.row(a[1]), bx = grid.col(b[0]), by = grid.row(b[1]);
        if (ay === by) continue;
        const low = Math.max(0, Math.ceil(Math.min(ay, by))), high = Math.min(grid.ny - 1, Math.ceil(Math.max(ay, by)) - 1);
        for (let j = low; j <= high; j++) { let row = rows.get(j); if (!row) rows.set(j, row = []); row.push(ax + (j - ay) * (bx - ax) / (by - ay)); }
      }
    }
    let count = 0;
    for (const [j, xs] of rows) {
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const from = Math.max(0, Math.ceil(xs[k])), to = Math.min(grid.nx - 1, Math.ceil(xs[k + 1]) - 1);
        for (let i = from; i <= to; i++) { target[j * grid.nx + i] = value; count++; }
      }
    }
    return count;
  }
  function cellsInCircle(grid, lon, lat, radiusM) {
    const ci = grid.col(lon), cj = grid.row(lat), r = radiusM / grid.cell, cells = [];
    for (let j = Math.max(0, Math.floor(cj - r)); j <= Math.min(grid.ny - 1, Math.ceil(cj + r)); j++) for (let i = Math.max(0, Math.floor(ci - r)); i <= Math.min(grid.nx - 1, Math.ceil(ci + r)); i++) if (Math.hypot(i - ci, j - cj) <= r) cells.push(j * grid.nx + i);
    const i = Math.round(ci), j = Math.round(cj);
    if (!cells.length && i >= 0 && j >= 0 && i < grid.nx && j < grid.ny) cells.push(j * grid.nx + i);
    return cells;
  }
  // Slope steepness (tan) and upslope bearing from elevations in metres (central differences).
  function terrain(grid, elevation) {
    const {nx, ny, cell} = grid, tan = new Float32Array(grid.size), upslope = new Float32Array(grid.size);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const west = elevation[j * nx + Math.max(0, i - 1)], east = elevation[j * nx + Math.min(nx - 1, i + 1)], south = elevation[Math.max(0, j - 1) * nx + i], north = elevation[Math.min(ny - 1, j + 1) * nx + i];
      const dx = (east - west) / ((Math.min(nx - 1, i + 1) - Math.max(0, i - 1)) * cell), dy = (north - south) / ((Math.min(ny - 1, j + 1) - Math.max(0, j - 1)) * cell);
      const steepness = Math.hypot(dx, dy);
      tan[j * nx + i] = Number.isFinite(steepness) ? Math.min(1.5, steepness) : 0;
      upslope[j * nx + i] = steepness > 0 ? Math.atan2(dx, dy) : 0;
    }
    return {tan, upslope};
  }
  class Heap {
    constructor() { this.time = new Float64Array(1024); this.cell = new Int32Array(1024); this.length = 0; }
    push(time, cell) {
      if (this.length === this.time.length) { const t = new Float64Array(this.length * 2), c = new Int32Array(this.length * 2); t.set(this.time); c.set(this.cell); this.time = t; this.cell = c; }
      let k = this.length++;
      while (k > 0) { const parent = (k - 1) >> 1; if (this.time[parent] <= time) break; this.time[k] = this.time[parent]; this.cell[k] = this.cell[parent]; k = parent; }
      this.time[k] = time; this.cell[k] = cell;
    }
    pop() {
      const top = [this.time[0], this.cell[0]], time = this.time[--this.length], cell = this.cell[this.length];
      let k = 0;
      for (;;) {
        let child = 2 * k + 1;
        if (child >= this.length) break;
        if (child + 1 < this.length && this.time[child + 1] < this.time[child]) child++;
        if (this.time[child] >= time) break;
        this.time[k] = this.time[child]; this.cell[k] = this.cell[child]; k = child;
      }
      this.time[k] = time; this.cell[k] = cell;
      return top;
    }
  }
  /* input: {grid, fuel: Uint8Array of fuel-model numbers (0 = cannot burn), tan, upslope (optional),
     ignition: [cell indices], horizonMin, hours: [{wind km/h at 10 m, windFrom degrees, moisture, blocked}],
     shelteredFactor, windOffsetDeg, crown: {models: [..], canopyBaseM, foliarMoisture} | null}.
     Returns arrival times in minutes after ignition. Infinity = not reached; cells bordering the
     front may carry times slightly beyond the horizon, so compare against the wanted threshold. */
  function simulate(input) {
    const {grid, fuel, ignition, hours, horizonMin} = input, {nx, ny, cell} = grid;
    if (fuel.length !== grid.size || !hours.length || !(horizonMin > 0) || !ignition.length) throw new Error('Invalid simulation input');
    const tan = input.tan || new Float32Array(grid.size), upslope = input.upslope || new Float32Array(grid.size);
    // One extra forecast hour lets cells just beyond the horizon receive a time, which positions the contour.
    const steps = Math.min(hours.length, Math.ceil(horizonMin / 60) + 1), offset = (input.windOffsetDeg || 0) * RAD;
    const sheltered = input.shelteredFactor ?? .2, crown = input.crown || null;
    // Per hour and fuel model: fuel bed, wind factor and crown-fire potential (wind is uniform over the domain).
    const beds = [];
    for (let h = 0; h < steps; h++) {
      const hour = hours[h], windTo = ((hour.windFrom + 180) % 360) * RAD + offset, wind20 = fire.wind20ft(hour.wind), models = new Map();
      beds.push({windTo, wind20, models, blocked: Boolean(hour.blocked), crownRate: crown && !hour.blocked ? fire.crownRate(hour.moisture, wind20) : 0, crownRatio: 1 + .125 * wind20 / fire.FTMIN_PER_MPH, hour});
    }
    const bedFor = (h, model) => {
      const entry = beds[h];
      let item = entry.models.get(model);
      if (!item) {
        const bed = fire.fuelBed(model, entry.hour.moisture);
        item = {bed, pw: fire.windFactor(bed, entry.wind20 * fire.windAdjustment(bed, sheltered)), crown: Boolean(crown && crown.models.includes(model))};
        entry.models.set(model, item);
      }
      return item;
    };
    const crownLimit = crown ? fire.crownThreshold(crown.canopyBaseM, crown.foliarMoisture) : Infinity;
    // Lazily cached per cell and hour: heading rate (m/min), heading bearing, eccentricity.
    const cache = new Float32Array(grid.size * steps * 3).fill(NaN);
    const result = {arrival: new Float64Array(grid.size).fill(Infinity), maxFlameM: 0, maxIntensityKw: 0, crownFire: false, reachedEdge: false, burnableIgnition: 0, start: null};
    const crowned = new Uint8Array(grid.size * steps);
    function state(index, h) {
      const base = (index * steps + h) * 3;
      if (cache[base] === cache[base]) return base;
      let ros = 0, direction = 0, eccentricity = 0;
      const entry = beds[h];
      if (fuel[index] && !entry.blocked) {
        const item = bedFor(h, fuel[index]);
        if (item.bed.r0 > 0) {
          const head = fire.combine(item.bed, item.pw, entry.windTo, item.bed.slopeK * tan[index] * tan[index], upslope[index]);
          let rate = head.ros;
          direction = head.direction; eccentricity = head.eccentricity;
          // Unfavourable scenario: a conifer stand above the initiation threshold runs as an active crown fire.
          if (item.crown && fire.intensity(item.bed, rate).kwPerM >= crownLimit && entry.crownRate > rate) {
            rate = entry.crownRate; direction = entry.windTo;
            eccentricity = Math.sqrt(entry.crownRatio * entry.crownRatio - 1) / entry.crownRatio;
            crowned[index * steps + h] = 1;
          }
          ros = rate / fire.FT_PER_M;
        }
      }
      cache[base] = ros; cache[base + 1] = direction; cache[base + 2] = eccentricity;
      return base;
    }
    // Time after burning `length` metres on bearing `bearing` inside one cell, starting at `time`.
    function advance(index, bearing, length, time) {
      let h = Math.floor(time / 60);
      while (h < steps) {
        const base = state(index, h), ros = cache[base];
        if (ros > 0) {
          const e = cache[base + 2], rate = ros * (1 - e) / (1 - e * Math.cos(bearing - cache[base + 1])), available = (h + 1) * 60 - time;
          if (rate * available >= length) return time + length / rate;
          length -= rate * available;
        }
        time = ++h * 60;
      }
      return Infinity;
    }
    function record(index, time) {
      const h = Math.min(steps - 1, Math.floor(time / 60)), base = state(index, h), ros = cache[base];
      if (!(ros > 0)) return null;
      const crown = crowned[index * steps + h] === 1, item = bedFor(h, fuel[index]), behaviour = fire.intensity(item.bed, ros * fire.FT_PER_M);
      if (crown) result.crownFire = true;
      else { result.maxFlameM = Math.max(result.maxFlameM, behaviour.flameM); result.maxIntensityKw = Math.max(result.maxIntensityKw, behaviour.kwPerM); }
      return {rosMPerMin: ros, directionDeg: (cache[base + 1] / RAD % 360 + 360) % 360, flameM: crown ? null : behaviour.flameM, intensityKw: crown ? null : behaviour.kwPerM, crownFire: crown, fuelModel: fuel[index]};
    }
    const heap = new Heap();
    for (const index of ignition) {
      if (!(index >= 0 && index < grid.size)) throw new Error('Ignition outside the grid');
      if (result.arrival[index] === 0) continue;
      result.arrival[index] = 0; heap.push(0, index);
      if (fuel[index]) { result.burnableIgnition++; const first = record(index, 0); if (first && (!result.start || first.rosMPerMin > result.start.rosMPerMin)) result.start = first; }
    }
    while (heap.length) {
      const [time, index] = heap.pop();
      if (time > horizonMin) break;
      if (time > result.arrival[index] || !fuel[index]) continue;
      const i = index % nx, j = (index - i) / nx;
      if (time > 0) record(index, time);
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) result.reachedEdge = true;
      for (const step of NEIGHBOURS) {
        const ni = i + step.dx, nj = j + step.dy;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const next = nj * nx + ni;
        if (!fuel[next] || result.arrival[next] <= time) continue;
        // A knight move crosses two intermediate cells and needs both burnable; a diagonal move may
        // not pass the corner between two unburnable cells.
        const sx = Math.sign(step.dx), sy = Math.sign(step.dy);
        if (step.length > 2 ? !fuel[(j + (Math.abs(step.dy) > 1 ? sy : 0)) * nx + i + (Math.abs(step.dx) > 1 ? sx : 0)] || !fuel[(j + sy) * nx + i + sx] : step.length > 1 && !fuel[j * nx + i + sx] && !fuel[(j + sy) * nx + i]) continue;
        const half = step.length * cell / 2, arrive = advance(next, step.bearing, half, advance(index, step.bearing, half, time));
        if (arrive < result.arrival[next]) { result.arrival[next] = arrive; heap.push(arrive, next); }
      }
    }
    return result;
  }
  // Earliest arrival over several runs (envelope of scenarios).
  function envelope(arrivals) {
    const merged = Float64Array.from(arrivals[0]);
    for (const other of arrivals.slice(1)) for (let k = 0; k < merged.length; k++) if (other[k] < merged[k]) merged[k] = other[k];
    return merged;
  }
  // Marching squares over cell centres: closed rings with the burned side on the left, so outer
  // rings run counter-clockwise and holes clockwise (GeoJSON order). Returns MultiPolygon coordinates.
  function isochrone(grid, arrival, levelMin) {
    const {nx, ny} = grid, w = nx + 2;
    const value = (i, j) => i < 1 || j < 1 || i > nx || j > ny ? Infinity : arrival[(j - 1) * nx + i - 1];
    // Linear between two timed cells; halfway (the cell edge) towards unburnable or untimed cells.
    const cross = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? (levelMin - a) / (b - a) : .5;
    const next = new Map(), points = new Map();
    const horizontal = (i, j) => { const key = 2 * (j * w + i); if (!points.has(key)) { const a = value(i, j), b = value(i + 1, j); points.set(key, [i + cross(a, b) - 1, j - 1]); } return key; };
    const vertical = (i, j) => { const key = 2 * (j * w + i) + 1; if (!points.has(key)) { const a = value(i, j), b = value(i, j + 1); points.set(key, [i - 1, j + cross(a, b) - 1]); } return key; };
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const a = value(i, j) <= levelMin, b = value(i + 1, j) <= levelMin, c = value(i + 1, j + 1) <= levelMin, d = value(i, j + 1) <= levelMin, code = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const B = () => horizontal(i, j), T = () => horizontal(i, j + 1), L = () => vertical(i, j), R = () => vertical(i + 1, j);
      const link = (from, to) => next.set(from(), to());
      const centre = (value(i, j) + value(i + 1, j) + value(i + 1, j + 1) + value(i, j + 1)) / 4 <= levelMin;
      switch (code) {
        case 1: link(B, L); break; case 2: link(R, B); break; case 4: link(T, R); break; case 8: link(L, T); break;
        case 3: link(R, L); break; case 6: link(T, B); break; case 12: link(L, R); break; case 9: link(B, T); break;
        case 7: link(T, L); break; case 11: link(R, T); break; case 13: link(B, R); break; case 14: link(L, B); break;
        case 5: if (centre) { link(B, R); link(T, L); } else { link(B, L); link(T, R); } break;
        case 10: if (centre) { link(L, B); link(R, T); } else { link(R, B); link(L, T); } break;
      }
    }
    const rings = [];
    for (const start of [...next.keys()]) {
      if (!next.has(start)) continue;
      const ring = [];
      for (let key = start; next.has(key);) { ring.push(points.get(key)); const following = next.get(key); next.delete(key); key = following; }
      if (ring.length < 3) continue;
      let area = 0;
      for (let k = 0; k < ring.length; k++) { const p = ring[k], q = ring[(k + 1) % ring.length]; area += p[0] * q[1] - q[0] * p[1]; }
      rings.push({ring, area: area / 2});
    }
    const inside = (point, ring) => { let hit = false; for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) { const p = ring[k], q = ring[m]; if ((p[1] > point[1]) !== (q[1] > point[1]) && point[0] < (q[0] - p[0]) * (point[1] - p[1]) / (q[1] - p[1]) + p[0]) hit = !hit; } return hit; };
    const outers = rings.filter(r => r.area > 0).sort((p, q) => p.area - q.area).map(r => ({...r, holes: []}));
    for (const hole of rings.filter(r => r.area < 0)) outers.find(outer => inside(hole.ring[0], outer.ring))?.holes.push(hole.ring);
    const close = ring => { const out = ring.map(([col, row]) => grid.lonLat(col, row).map(v => Math.round(v * 1e6) / 1e6)); out.push([...out[0]]); return out; };
    return outers.map(outer => [close(outer.ring), ...outer.holes.map(close)]);
  }
  // Burned cell area and farthest reach from the origin for one time threshold.
  function summary(grid, arrival, levelMin, originLon, originLat) {
    const oi = grid.col(originLon), oj = grid.row(originLat);
    let cells = 0, far = 0, fi = oi, fj = oj;
    for (let k = 0; k < arrival.length; k++) if (arrival[k] <= levelMin) {
      cells++;
      const i = k % grid.nx, j = (k - i) / grid.nx, distance = Math.hypot(i - oi, j - oj);
      if (distance > far) { far = distance; fi = i; fj = j; }
    }
    return {areaHa: cells * grid.cell * grid.cell / 10000, reachM: far * grid.cell, bearingDeg: far > 0 ? (Math.atan2(fi - oi, fj - oj) / RAD + 360) % 360 : null};
  }
  // Earliest modelled arrival within `radiusM` of a place.
  function earliestNear(grid, arrival, lon, lat, radiusM) {
    let best = Infinity;
    for (const index of cellsInCircle(grid, lon, lat, radiusM)) if (arrival[index] < best) best = arrival[index];
    return best;
  }
  const api = {createGrid, rasterize, cellsInCircle, terrain, simulate, envelope, isochrone, summary, earliestNear};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IgnisSpread = api;
})(typeof window !== 'undefined' ? window : globalThis);
