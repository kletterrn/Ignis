/* Minimum-travel-time fire growth on a terrain / land-cover grid (after Finney 2002).
   Unsuppressed model scenario: no fire-fighting except lines the user draws. Barriers narrower than a
   cell (roads, railways, watercourses, drawn lines) stop the fire where they are wider than its flame
   length; optional spotting carries the fire across gaps up to the maximum spotting distance. */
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
  // Linear barriers narrower than a cell. `barriers` = [{widthM, lines: [[[lon, lat], ...], ...]}].
  // Segments are kept in cell coordinates and listed for every cell they pass through, so a move between
  // two cells is tested against the few segments nearby. `near` marks cells within two cells of a
  // barrier: moves that start or end elsewhere need no test.
  function barrierIndex(grid, barriers) {
    const {nx, ny} = grid, segments = [], bins = new Map(), near = new Uint8Array(grid.size);
    for (const barrier of barriers || []) {
      if (!(barrier.widthM > 0)) continue;
      for (const line of barrier.lines) for (let k = 0; k + 1 < line.length; k++) {
        const x0 = grid.col(line[k][0]), y0 = grid.row(line[k][1]), x1 = grid.col(line[k + 1][0]), y1 = grid.row(line[k + 1][1]);
        if (Math.max(x0, x1) < -1 || Math.min(x0, x1) > nx || Math.max(y0, y1) < -1 || Math.min(y0, y1) > ny) continue;
        const id = segments.length, steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 10));
        segments.push([x0, y0, x1, y1, barrier.widthM]);
        for (let n = 0; n <= steps; n++) {
          const i = Math.round(x0 + (x1 - x0) * n / steps), j = Math.round(y0 + (y1 - y0) * n / steps);
          if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
          const cell = j * nx + i;
          let list = bins.get(cell);
          if (!list) bins.set(cell, list = []);
          if (list.at(-1) === id) continue;
          list.push(id);
          for (let b = Math.max(0, j - 2); b <= Math.min(ny - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(nx - 1, i + 2); a++) near[b * nx + a] = 1;
        }
      }
    }
    const stamp = new Int32Array(segments.length).fill(-1);
    let query = 0;
    // Widest barrier crossed by the straight move from the centre of cell (i, j) to that of (ni, nj); 0 if
    // none. `index.normal` then holds the bearing (radians) perpendicular to that barrier, towards the side
    // the move goes to: the fire meets the barrier with the part of its front that faces this way.
    const index = {near, crossing, count: segments.length, normal: 0};
    function crossing(i, j, ni, nj) {
      query++;
      let widest = 0;
      for (let b = Math.max(0, Math.min(j, nj) - 1); b <= Math.min(ny - 1, Math.max(j, nj) + 1); b++) for (let a = Math.max(0, Math.min(i, ni) - 1); a <= Math.min(nx - 1, Math.max(i, ni) + 1); a++) {
        const list = bins.get(b * nx + a);
        if (!list) continue;
        for (const id of list) {
          if (stamp[id] === query) continue;
          stamp[id] = query;
          const segment = segments[id];
          if (segment[4] > widest && intersects(i, j, ni, nj, segment[0], segment[1], segment[2], segment[3])) {
            widest = segment[4];
            const sx = segment[2] - segment[0], sy = segment[3] - segment[1], side = sy * (ni - i) - sx * (nj - j) >= 0 ? 1 : -1;
            index.normal = Math.atan2(side * sy, -side * sx);
          }
        }
      }
      return widest;
    }
    return index;
  }
  // Whether segment p1-p2 and segment p3-p4 intersect (touching counts; parallel segments do not).
  function intersects(x1, y1, x2, y2, x3, y3, x4, y4) {
    const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
    if (Math.abs(d) < 1e-12) return false;
    const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d, u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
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
     shelteredFactor, windOffsetDeg, crown: {models: [..], canopyBaseM, foliarMoisture} | null,
     barriers: barrierIndex(...) (optional), spotting: {coverHeightM: {[fuel model]: metres}, delayMin,
     crown: torching-tree description for fire.torchingSpotDistance (optional)} (optional)}.
     A barrier stops a move that crosses it unless the flame length of the front facing it (the
     elliptical rate perpendicular to the barrier, so a flank running along a road meets it with flank
     intensity) exceeds its width: Wilson (1988) found flame length a fair estimate of the firebreak width a grass fire
     breaches by flame contact. Crown fire breaches every barrier. With spotting, each burning cell
     throws firebrands downwind up to the Albini (1983) maximum spotting distance; where that path
     crosses unburnable ground or a barrier, the first burnable cell beyond it ignites after the
     brands' flight time plus `delayMin`. Spotting into continuous fuel is not modelled separately.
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
    const result = {arrival: new Float64Array(grid.size).fill(Infinity), maxFlameM: 0, maxIntensityKw: 0, crownFire: false, reachedEdge: false, burnableIgnition: 0, start: null, held: 0, spots: 0, crownSpots: 0, spotCells: []};
    const barriers = input.barriers && input.barriers.count ? input.barriers : null, spotting = input.spotting || null;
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
          // A listed stand above the initiation threshold counts as crown fire. It runs at the active
          // crown-fire rate where that is faster than the surface fire below it; in a grass-rich
          // stand the surface rate can be the faster one and is then kept.
          if (item.crown && fire.intensity(item.bed, rate).kwPerM >= crownLimit) {
            crowned[index * steps + h] = 1;
            if (entry.crownRate > rate) {
              rate = entry.crownRate; direction = entry.windTo;
              eccentricity = Math.sqrt(entry.crownRatio * entry.crownRatio - 1) / entry.crownRatio;
            }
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
    // Flame length (m) of the fire leaving `index` on `bearing` at `time`; crown fire counts as unlimited.
    function flameToward(index, bearing, time) {
      const h = Math.min(steps - 1, Math.floor(time / 60)), base = state(index, h), ros = cache[base];
      if (!(ros > 0)) return 0;
      if (crowned[index * steps + h]) return Infinity;
      const e = cache[base + 2], rate = ros * (1 - e) / (1 - e * Math.cos(bearing - cache[base + 1]));
      return fire.intensity(bedFor(h, fuel[index]).bed, rate * fire.FT_PER_M).flameM;
    }
    // Firebrands from a burning cell: across unburnable ground or a barrier to the first fuel beyond.
    // A cell in crown fire (torching or crowning trees) throws them farther, Albini (1979). As for surface
    // fire, they are not landed inside continuous fuel: the distance is an upper limit, and igniting at it
    // ahead of every crowning cell would make the fire leapfrog at the maximum distance.
    function spot(index, time) {
      const h = Math.min(steps - 1, Math.floor(time / 60)), base = state(index, h), ros = cache[base], entry = beds[h];
      if (!(ros > 0)) return;
      const flame = fire.intensity(bedFor(h, fuel[index]).bed, ros * fire.FT_PER_M).flameM, cover = spotting.coverHeightM?.[fuel[index]] || 0;
      let reach = fire.spotDistance(flame, entry.wind20, cover) / cell;
      const torching = spotting.crown && crowned[index * steps + h] === 1;
      if (torching) reach = Math.max(reach, fire.torchingSpotDistance(entry.wind20, cover, spotting.crown) / cell);
      if (!(reach > 1)) return;
      const dx = Math.sin(entry.windTo), dy = Math.cos(entry.windTo), i0 = index % nx, j0 = (index - i0) / nx;
      const land = (target, s) => {
        const arrive = time + s * cell / Math.max(entry.wind20 / fire.FT_PER_M, 1) + (spotting.delayMin ?? 10);
        if (arrive < result.arrival[target]) {
          if (result.arrival[target] === Infinity) { result.spots++; if (torching) result.crownSpots++; if (result.spotCells.length < 200) result.spotCells.push({from: index, to: target, minutes: arrive, crown: torching}); }
          result.arrival[target] = arrive; heap.push(arrive, target);
        }
      };
      let pi = i0, pj = j0, gap = false;
      for (let s = .5; s <= reach; s += .5) {
        const ci = Math.round(i0 + dx * s), cj = Math.round(j0 + dy * s);
        if (ci === pi && cj === pj) continue;
        if (ci < 0 || cj < 0 || ci >= nx || cj >= ny) return;
        const target = cj * nx + ci;
        if (!fuel[target] || (barriers && barriers.near[target] && barriers.crossing(pi, pj, ci, cj) > 0)) gap = true;
        else if (gap) { land(target, s); return; }
        pi = ci; pj = cj;
      }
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
      if (spotting) spot(index, time);
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) result.reachedEdge = true;
      const guarded = barriers && barriers.near[index];
      for (const step of NEIGHBOURS) {
        const ni = i + step.dx, nj = j + step.dy;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const next = nj * nx + ni;
        if (!fuel[next] || result.arrival[next] <= time) continue;
        // A knight move crosses two intermediate cells and needs both burnable; a diagonal move may
        // not pass the corner between two unburnable cells.
        const sx = Math.sign(step.dx), sy = Math.sign(step.dy);
        if (step.length > 2 ? !fuel[(j + (Math.abs(step.dy) > 1 ? sy : 0)) * nx + i + (Math.abs(step.dx) > 1 ? sx : 0)] || !fuel[(j + sy) * nx + i + sx] : step.length > 1 && !fuel[j * nx + i + sx] && !fuel[(j + sy) * nx + i]) continue;
        if (guarded && barriers.near[next]) {
          const width = barriers.crossing(i, j, ni, nj);
          if (width > 0 && !(flameToward(index, barriers.normal, time) > width)) { result.held++; continue; }
        }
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
  // Colour stops [[u, r, g, b, alpha], ...] as 256 RGBA entries spread evenly from the first stop to the last.
  function colourRamp(stops) {
    const first = stops[0][0], span = stops.at(-1)[0] - first, colours = new Uint8ClampedArray(1024);
    for (let k = 0; k < 256; k++) {
      const u = first + span * k / 255;
      let s = 0;
      while (s < stops.length - 2 && u > stops[s + 1][0]) s++;
      const a = stops[s], b = stops[s + 1], f = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0])));
      for (let c = 0; c < 3; c++) colours[k * 4 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f;
      colours[k * 4 + 3] = 255 * (a[4] + (b[4] - a[4]) * f);
    }
    return {first, span, colours};
  }
  // Rounds a closed ring for display (the first point is repeated at the end): each pass moves every
  // vertex a quarter of the way towards each neighbour, which turns grid steps into even curves. Small
  // rings are returned unchanged. For drawing only: areas and exports use the unsmoothed ring.
  function smoothRing(ring, passes = 3) {
    if (ring.length < 9) return ring;
    let points = ring.slice(0, -1);
    for (let pass = 0; pass < passes; pass++) {
      const count = points.length;
      points = points.map((point, k) => { const a = points[(k + count - 1) % count], b = points[(k + 1) % count]; return [(a[0] + 2 * point[0] + b[0]) / 4, (a[1] + 2 * point[1] + b[1]) / 4]; });
    }
    points.push([...points[0]]);
    return points;
  }
  // Smooth picture of the fire at one moment: size × size RGBA pixels, north up, over the grid's
  // extent. Arrival times are interpolated between cell centres, so the edge moves continuously.
  // style.stops = [[u, r, g, b, alpha], ...] over u = minutes since the fire arrived / style.glow;
  // before the first stop a pixel is transparent, after the last it keeps the last colour.
  // style.window = [x0, y0, x1, y1] in cell coordinates limits the picture to part of the grid
  // (default: the whole grid, [-.5, -.5, nx - .5, ny - .5]).
  function paint(grid, arrival, minutes, size, style, out) {
    const pixels = out || new Uint8ClampedArray(size * size * 4), {nx, ny} = grid, {first, span, colours: ramp} = colourRamp(style.stops);
    const [x0, y0, x1, y1] = style.window || [-.5, -.5, nx - .5, ny - .5];
    for (let py = 0; py < size; py++) {
      const fy = y1 - (py + .5) / size * (y1 - y0), j0 = Math.floor(fy), ty = fy - j0;
      for (let px = 0; px < size; px++) {
        const fx = x0 + (px + .5) / size * (x1 - x0), i0 = Math.floor(fx), tx = fx - i0, at = (py * size + px) * 4;
        let sum = 0, weight = 0;
        for (let corner = 0; corner < 4; corner++) {
          const i = i0 + (corner & 1), j = j0 + (corner >> 1);
          if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
          const value = arrival[j * nx + i];
          if (value === Infinity) continue;
          const w = (corner & 1 ? tx : 1 - tx) * (corner >> 1 ? ty : 1 - ty);
          sum += w * value; weight += w;
        }
        const u = weight >= .5 ? (minutes - sum / weight) / style.glow : -Infinity;
        if (u < first) { pixels[at + 3] = 0; continue; }
        const k = Math.min(255, Math.round((u - first) / span * 255)) * 4;
        pixels[at] = ramp[k]; pixels[at + 1] = ramp[k + 1]; pixels[at + 2] = ramp[k + 2];
        // Fade out towards cells the fire never reaches (water, built-up land, beyond the horizon).
        pixels[at + 3] = ramp[k + 3] * Math.min(1, (weight - .5) / .25);
      }
    }
    return pixels;
  }
  // Fire behaviour where the front passed each cell, from the front's own speed there (the slope of
  // the arrival-time field): flanks and rear burn slower and lower than the head. Takes the
  // simulation input and an arrival field (also an envelope of several runs). Returns per cell the
  // rate in m/min, the surface flame length in m, a crown-fire flag and the attack class 1-4 by
  // flame length (0 = not reached or cannot burn; crown fire counts as class 4).
  function behaviour(input, arrival) {
    const {grid, fuel, hours} = input, {nx, ny, cell} = grid, size = grid.size;
    const tan = input.tan || new Float32Array(size), upslope = input.upslope || new Float32Array(size);
    const sheltered = input.shelteredFactor ?? .2, crown = input.crown || null, crownLimit = crown ? fire.crownThreshold(crown.canopyBaseM, crown.foliarMoisture) : Infinity;
    const rate = new Float32Array(size), flame = new Float32Array(size), crowned = new Uint8Array(size), klass = new Uint8Array(size), cache = new Map();
    const lookup = (h, model) => {
      let item = cache.get(h * 256 + model);
      if (!item) {
        const hour = hours[h], wind20 = fire.wind20ft(hour.wind), bed = fire.fuelBed(model, hour.moisture);
        item = {bed, pw: fire.windFactor(bed, wind20 * fire.windAdjustment(bed, sheltered)), windTo: ((hour.windFrom + 180) % 360) * RAD, crownRate: crown && crown.models.includes(model) ? fire.crownRate(hour.moisture, wind20) : 0};
        cache.set(h * 256 + model, item);
      }
      return item;
    };
    // Change of arrival time per cell along one axis; untimed neighbours (unburnable, never reached) are left out.
    const slope = (before, here, after) => before < Infinity && after < Infinity ? (after - before) / 2 : after < Infinity ? after - here : before < Infinity ? here - before : 0;
    for (let index = 0; index < size; index++) {
      const time = arrival[index];
      if (!(time < Infinity) || !fuel[index]) continue;
      klass[index] = 1;
      const h = Math.min(hours.length - 1, Math.floor(time / 60));
      if (hours[h].blocked) continue;
      const item = lookup(h, fuel[index]);
      if (!(item.bed.r0 > 0)) continue;
      const i = index % nx, j = (index - i) / nx;
      const head = fire.combine(item.bed, item.pw, item.windTo, item.bed.slopeK * tan[index] * tan[index], upslope[index]).ros;
      const crowning = item.crownRate > 0 && fire.intensity(item.bed, head).kwPerM >= crownLimit;
      const gradient = Math.hypot(slope(i > 0 ? arrival[index - 1] : Infinity, time, i < nx - 1 ? arrival[index + 1] : Infinity), slope(j > 0 ? arrival[index - nx] : Infinity, time, j < ny - 1 ? arrival[index + nx] : Infinity));
      const limit = (crowning ? Math.max(item.crownRate, head) : head) / fire.FT_PER_M, speed = gradient > 0 ? Math.min(limit, cell / gradient) : limit;
      const surface = fire.intensity(item.bed, Math.min(speed * fire.FT_PER_M, head));
      rate[index] = speed; flame[index] = surface.flameM;
      if (crowning && surface.kwPerM >= crownLimit) { crowned[index] = 1; klass[index] = 4; }
      else klass[index] = fire.suppressionClass(surface.flameM);
    }
    return {rate, flame, crowned, klass};
  }
  // Operational picture at one moment: the active edge as a band `style.bandM` metres deep, coloured
  // by attack class, over a plain burned area. Colours are [r, g, b, alpha]; style.classes is indexed
  // by class (a single entry colours the whole edge), style.burned fills behind the edge and
  // style.casing (optional) outlines it over `style.casingM` metres ahead. Edges are blended over one
  // pixel, measured in metres behind the front, so they stay smooth when the map enlarges the picture.
  // style.window limits the picture to part of the grid, as in `paint`.
  function paintFront(grid, arrival, behaviourOf, minutes, size, style, out) {
    const pixels = out || new Uint8ClampedArray(size * size * 4), {nx, ny} = grid, {rate, klass} = behaviourOf, classes = style.classes, last = classes.length - 1, burned = style.burned;
    const [x0, y0, x1, y1] = style.window || [-.5, -.5, nx - .5, ny - .5];
    const px = Math.max(x1 - x0, y1 - y0) * grid.cell / size, band = Math.max(style.bandM, 2.5 * px), casing = style.casing ? Math.max(style.casingM || 0, 1.2 * px) : 0, outline = style.casing || [0, 0, 0, 0];
    const unit = value => value < 0 ? 0 : value > 1 ? 1 : value;
    for (let py = 0; py < size; py++) {
      const fy = y1 - (py + .5) / size * (y1 - y0), j0 = Math.floor(fy), ty = fy - j0;
      for (let col = 0; col < size; col++) {
        const fx = x0 + (col + .5) / size * (x1 - x0), i0 = Math.floor(fx), tx = fx - i0, at = (py * size + col) * 4;
        let sum = 0, speed = 0, weight = 0, r = 0, g = 0, b = 0, a = 0;
        for (let corner = 0; corner < 4; corner++) {
          const i = i0 + (corner & 1), j = j0 + (corner >> 1);
          if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
          const cell = j * nx + i, value = arrival[cell];
          if (value === Infinity) continue;
          const w = (corner & 1 ? tx : 1 - tx) * (corner >> 1 ? ty : 1 - ty), colour = classes[klass[cell] < last ? klass[cell] : last];
          sum += w * value; speed += w * rate[cell]; weight += w;
          r += w * colour[0]; g += w * colour[1]; b += w * colour[2]; a += w * colour[3];
        }
        pixels[at + 3] = 0;
        if (weight < .5) continue;
        // Metres behind the front (negative: ahead of it). A front that does not move has no band.
        const since = minutes - sum / weight, metres = speed > 1e-6 * weight ? since * speed / weight : since >= 0 ? Infinity : -Infinity;
        if (metres < -casing - px) continue;
        const behind = unit(metres / px + .5), spent = metres === Infinity ? 1 : unit((metres - band) / px + .5), fresh = (1 - spent) / weight;
        const inner = behind * (a * fresh + burned[3] * spent), outer = casing ? (1 - behind) * unit((metres + casing) / px + .5) * outline[3] : 0, alpha = inner + outer;
        if (!(alpha > 0)) continue;
        pixels[at] = ((r * fresh + burned[0] * spent) * inner + outline[0] * outer) / alpha;
        pixels[at + 1] = ((g * fresh + burned[1] * spent) * inner + outline[1] * outer) / alpha;
        pixels[at + 2] = ((b * fresh + burned[2] * spent) * inner + outline[2] * outer) / alpha;
        // Fade out towards cells the fire never reaches (water, built-up land, beyond the horizon).
        pixels[at + 3] = 255 * alpha * Math.min(1, (weight - .5) / .25);
      }
    }
    return pixels;
  }
  // Active fire edge at each of `times` (minutes): approximate length in metres per attack class
  // (index 1-4) and the fastest front speed. A burned cell counts while a neighbour is still to burn;
  // edges towards unburnable land, and fronts that have stopped, are not active. The length counts
  // open cell sides, scaled by pi/4 (exact for a circle, within about a fifth for straight fronts).
  function frontProfile(grid, arrival, behaviourOf, times) {
    const {nx, ny, cell} = grid, {rate, klass} = behaviourOf, side = cell * Math.PI / 4;
    return times.map(minutes => {
      const lengthM = [0, 0, 0, 0, 0];
      let headRate = 0, totalM = 0;
      const open = index => { const value = arrival[index]; return value > minutes && value < Infinity ? 1 : 0; };
      for (let index = 0; index < arrival.length; index++) {
        if (!(arrival[index] <= minutes) || !klass[index]) continue;
        const i = index % nx, j = (index - i) / nx;
        const sides = (i > 0 ? open(index - 1) : 0) + (i < nx - 1 ? open(index + 1) : 0) + (j > 0 ? open(index - nx) : 0) + (j < ny - 1 ? open(index + nx) : 0);
        if (!sides) continue;
        lengthM[klass[index]] += sides * side; totalM += sides * side;
        if (rate[index] > headRate) headRate = rate[index];
      }
      return {minutes, lengthM, totalM, headRate};
    });
  }
  /* Fire-fighting as a race between line building and the fire edge, after the containment logic of
     Fried & Fried (1996, Forest Science 42): forces build line along the edge from `atMin`, each at the
     published production rate for the fuel it works in (NWCG Fireline Handbook, PMS 410-1, 2004,
     Appendix A: initial action by engine crews of five or more, sustained 20-person crews), and only
     where the edge's flame length lets them attack directly (Andrews & Rothermel 1982: hand tools below
     1.2 m, engines below 2.4 m; never at crown fire). The fire counts as contained at the first step
     at which the line built so far is as long as the active edge of the unsuppressed fire and no part of
     that edge is beyond the forces' limit. The active edge of the unsuppressed fire is longer than that
     of a fire being fought, so containment comes later than in the real tactic; the published rates
     are higher than crews achieved in a field study (Broyles 2011), which works the other way.
     plan = {groups: [{kind: 'engine' | 'crew', count, atMin}]}; front = behaviour(...). Returns
     {containedMin (null if not within the horizon), arrival (cells burned by then; others Infinity),
     steps: [{minutes, builtM, edgeM, hotM}], builtM}. */
  const CHAIN_M = 20.1168;
  const PRODUCTION = {
    engine: {limitM: 2.4, chainsPerHour: {1: 40, 2: 25, 3: 16, 4: 20, 5: 20, 6: 20, 7: 20, 8: 60, 9: 60, 10: 20, 11: 20, 12: 20, 13: 20}},
    crew: {limitM: 1.2, chainsPerHour: {1: 18, 2: 16, 3: 3, 4: 3, 5: 4, 6: 4, 7: 2, 8: 24, 9: 24, 10: 4, 11: 9, 12: 4, 13: 3}}
  };
  function contain(grid, arrival, fuel, front, plan, horizonMin, stepMin = 5) {
    const {nx, ny, cell} = grid, side = cell * Math.PI / 4, groups = (plan.groups || []).filter(group => group.count > 0 && PRODUCTION[group.kind]);
    const out = {containedMin: null, arrival, steps: [], builtM: 0};
    if (!groups.length) return out;
    const first = Math.max(0, Math.min(...groups.map(group => group.atMin)));
    let built = 0;
    for (let minutes = first + stepMin; minutes <= horizonMin + 1e-9; minutes += stepMin) {
      const lengthBy = {}, open = index => { const value = arrival[index]; return value > minutes && value < Infinity ? 1 : 0; };
      let edge = 0, hot = 0;
      const present = groups.filter(group => group.atMin < minutes), limit = Math.max(0, ...present.map(group => PRODUCTION[group.kind].limitM));
      const attackable = {engine: 0, crew: 0}, weighted = {engine: 0, crew: 0};
      for (let index = 0; index < arrival.length; index++) {
        if (!(arrival[index] <= minutes) || !fuel[index]) continue;
        const i = index % nx, j = (index - i) / nx;
        const sides = (i > 0 ? open(index - 1) : 0) + (i < nx - 1 ? open(index + 1) : 0) + (j > 0 ? open(index - nx) : 0) + (j < ny - 1 ? open(index + nx) : 0);
        if (!sides) continue;
        const length = sides * side, flame = front.crowned[index] ? Infinity : front.flame[index];
        edge += length;
        if (!(flame < limit)) hot += length;
        for (const kind of ['engine', 'crew']) if (flame < PRODUCTION[kind].limitM) { attackable[kind] += length; weighted[kind] += length * (PRODUCTION[kind].chainsPerHour[fuel[index]] || 0); }
        lengthBy[fuel[index]] = (lengthBy[fuel[index]] || 0) + length;
      }
      // Line built in this step: each group works at the length-weighted rate over the edge it may attack.
      for (const group of present) {
        const kind = group.kind, active = Math.min(stepMin, minutes - group.atMin);
        if (attackable[kind] > 0) built += group.count * weighted[kind] / attackable[kind] * CHAIN_M / 60 * active;
      }
      out.steps.push({minutes, builtM: Math.round(built), edgeM: Math.round(edge), hotM: Math.round(hot)});
      if (edge > 0 && built >= edge && hot <= .02 * edge) { out.containedMin = minutes; break; }
      if (edge === 0 && minutes > first + stepMin) { out.containedMin = minutes; break; }
    }
    out.builtM = Math.round(built);
    if (out.containedMin !== null) { const t = out.containedMin; out.arrival = Float64Array.from(arrival, value => value <= t ? value : Infinity); }
    return out;
  }
  // Earliest modelled arrival along lines of [lon, lat] points (a road, a railway), with the place
  // where the fire first reaches them. Points outside the grid are ignored.
  function earliestAlong(grid, arrival, lines) {
    let best = Infinity, where = null;
    const probe = (lon, lat) => {
      const i = Math.round(grid.col(lon)), j = Math.round(grid.row(lat));
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.ny) return;
      const value = arrival[j * grid.nx + i];
      if (value < best) { best = value; where = [lon, lat]; }
    };
    for (const line of lines) for (let k = 0; k < line.length; k++) {
      probe(line[k][0], line[k][1]);
      if (k + 1 === line.length) break;
      const next = line[k + 1], steps = Math.min(4000, Math.ceil(Math.hypot(grid.col(next[0]) - grid.col(line[k][0]), grid.row(next[1]) - grid.row(line[k][1])) * 2));
      for (let n = 1; n < steps; n++) probe(line[k][0] + (next[0] - line[k][0]) * n / steps, line[k][1] + (next[1] - line[k][1]) * n / steps);
    }
    return {minutes: best, where};
  }
  // Window of the grid that holds every cell reached by `levelMin`, with a margin of `margin` cells and
  // a shorter side of at least `ratio` times the longer one: [x0, y0, x1, y1] in cell coordinates.
  function reachedWindow(grid, arrival, levelMin, margin = 3, ratio = .4) {
    const {nx, ny} = grid;
    let i0 = nx, j0 = ny, i1 = -1, j1 = -1;
    for (let k = 0; k < arrival.length; k++) if (arrival[k] <= levelMin) { const i = k % nx, j = (k - i) / nx; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
    if (i1 < 0) return [-.5, -.5, nx - .5, ny - .5];
    const widen = (low, high, least, limit) => { const extra = Math.max(0, least - (high - low)) / 2; return [Math.max(-.5, low - extra), Math.min(limit - .5, high + extra)]; };
    const width = i1 - i0 + 2 * margin + 1, height = j1 - j0 + 2 * margin + 1;
    const [x0, x1] = widen(i0 - margin - .5, i1 + margin + .5, ratio * height, nx), [y0, y1] = widen(j0 - margin - .5, j1 + margin + .5, ratio * width, ny);
    return [x0, y0, x1, y1];
  }
  // Cells in order of arrival, to look up quickly which cells burn at a given moment.
  function timeline(arrival) {
    const order = [];
    for (let k = 0; k < arrival.length; k++) if (arrival[k] < Infinity) order.push(k);
    order.sort((a, b) => arrival[a] - arrival[b]);
    return {cells: Int32Array.from(order), times: Float64Array.from(order, k => arrival[k])};
  }
  // Range [from, to) of timeline entries the fire reached during the `windowMin` minutes up to `minutes`.
  function burning(line, minutes, windowMin) {
    const count = accept => { let low = 0, high = line.times.length; while (low < high) { const mid = (low + high) >> 1; if (accept(line.times[mid])) low = mid + 1; else high = mid; } return low; };
    return [count(time => time < minutes - windowMin), count(time => time <= minutes)];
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
  const api = {createGrid, rasterize, cellsInCircle, barrierIndex, intersects, terrain, simulate, envelope, isochrone, paint, colourRamp, smoothRing, behaviour, paintFront, frontProfile, PRODUCTION, contain, earliestAlong, reachedWindow, timeline, burning, summary, earliestNear};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IgnisSpread = api;
})(typeof window !== 'undefined' ? window : globalThis);
