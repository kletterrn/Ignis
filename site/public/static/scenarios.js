/* Scenario definitions and the run procedure of the spread model. Shared by the dashboard
   (static/forecast.js) and the hindcast harness (validation/hindcast), so that comparisons with
   past fires run exactly the code the public page runs. Model scenarios, never observations. */
(function(root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const fire = node ? require('./firemodel.js') : root.IgnisFireModel, spread = node ? require('./spread.js') : root.IgnisSpread, vegetation = node ? require('./vegetation.js') : root.IgnisVegetation;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  // Land-cover class → standard fuel model. Classes: 1 grassland, 2 arable land, 3 heath / scrub,
  // 4 forest counted as broadleaf, 5 forest counted as conifer / mixed, 6 wetland. Wetland is tall grass
  // (fuel model 3): the layer that carries fire in Central European bogs and marshes is purple moor
  // grass, reed or sedge with the dead leaves of earlier years, not the low green shrubs of model 5.
  // Definitions without class 6 treat wetland like heath, as before.
  // Conifer forest is fuel model 2 (timber with grass and understory): on the timed observations
  // of three German pine-forest fires it came within about a factor of two, where needle litter
  // (model 9, the first published definition) reached under a tenth of the observed area. See
  // validation/hindcast for the comparison and its limits.
  // Base: forecast wind. Unfavourable: same fuels, wind a quarter of the way to the gusts,
  // direction ±20°, drier dead and live fuel; crown fire is flagged above the initiation threshold.
  // Both: forest type from CORINE Land Cover 2018 where it is mapped (forestMap). Roads, railways,
  // watercourses and drawn lines stop the fire where they are wider than its
  // flame length; ditches and drains do not (ignoreBarriers): they are usually vegetated to the edge and
  // dry in the fire season, no fuel-free gap of the kind Wilson (1988) measured. Unfavourable only: spotting carries it across gaps up to the Albini (1983) maximum
  // spotting distance, with 15 m tree cover assumed downwind of forest and 10 minutes to take hold.
  // Crown fire throws firebrands from torching trees (Albini 1979): an assumed group of ten pines of 25 cm
  // diameter and 20 m height, a mature Scots pine stand on poor sandy soil.
  const SPOTTING = {coverHeightM: {2: 15, 8: 15, 9: 15, 10: 15}, delayMin: 10, crown: {dbhCm: 25, heightM: 20, count: 10}};
  // Live fuel: from satellite greenness where it loads (static/vegetation.js; the unfavourable scenario
  // takes greenness 0.2 lower), otherwise the fixed values in `live`.
  const BASE = {key: 'base', fuels: {1: 1, 2: 1, 3: 5, 4: 8, 5: 2, 6: 3}, shelteredFactor: .2, live: {herb: 90, woody: 100}, liveFromGreenness: true, greennessShift: 0, drier: 0, gustShare: 0, offsets: [0], crown: null, barriers: true, ignoreBarriers: ['ditch', 'drain'], spotting: null, forestMap: true};
  const WORST = {key: 'worst', fuels: {1: 1, 2: 1, 3: 5, 4: 9, 5: 2, 6: 3}, shelteredFactor: .3, live: {herb: 60, woody: 80}, liveFromGreenness: true, greennessShift: -.2, drier: 2, gustShare: .25, offsets: [-20, 0, 20], crown: {models: [2], canopyBaseM: 2, foliarMoisture: 100}, barriers: true, ignoreBarriers: ['ditch', 'drain'], spotting: SPOTTING, forestMap: true};
  // Live fuel moisture of a scenario: {herb, woody, cured}. `green` = result of vegetation.greenness or null.
  function liveFuelOf(scenario, green) {
    if (!(scenario.liveFromGreenness && green && Number.isFinite(green.greenness))) return {...scenario.live, cured: 0};
    // A pixel of 500 m to 1 km is mostly canopy: a low greenness shows drought or curing, a high one does not
    // prove a moist understory. The signal therefore only makes live fuel drier than the fixed values.
    const signal = vegetation.liveFuel(green.greenness + (scenario.greennessShift || 0));
    return {herb: Math.min(scenario.live.herb, signal.herb), woody: Math.min(scenario.live.woody, signal.woody), cured: signal.cured};
  }
  const fail = (code, message) => Object.assign(new Error(message), {code});

  // One entry per simulated hour (plus one beyond the horizon) for a scenario definition.
  // `series` = hourly [{time (ms), temp, humidity, rain, wind, windFrom, gust, snow}], oldest first,
  // starting some days before `startMs` so the dead fuel moisture can settle.
  function scenarioHours(series, startMs, horizon, scenario, green) {
    const moisture = fire.deadMoistureSeries(series), hours = [], live = liveFuelOf(scenario, green);
    for (let k = 0; k <= horizon; k++) {
      const index = Math.round((startMs + k * 3600000 + 1800000 - series[0].time) / 3600000), sample = series[index];
      if (!sample || ![sample.wind, sample.windFrom, sample.temp, sample.humidity].every(Number.isFinite)) throw fail('weather_coverage', 'Weather series does not cover the requested period');
      const gust = Number.isFinite(sample.gust) ? Math.max(sample.gust, sample.wind) : sample.wind, dead = moisture[index];
      hours.push({wind: sample.wind + scenario.gustShare * (gust - sample.wind), windFrom: sample.windFrom, blocked: sample.snow > .01, sample, moisture: {d1: Math.max(3, dead.d1 - scenario.drier), d10: Math.max(4, dead.d10 - scenario.drier), d100: Math.max(5, dead.d100 - scenario.drier), ...live}});
    }
    return hours;
  }
  // Official DWD warnings (CAP features of the DWD GeoServer layer Warnungen_Gemeinden) → {event, headline,
  // severity, group, onsetMs, expiresMs, gustKmh}. The gust is the lowest figure the warning gives for gusts
  // ("~85 [km/h]", "65-85 [km/h]"); warnings without one carry null.
  function readWarnings(features) {
    return (features || []).map(feature => {
      const p = feature.properties || {}, names = String(p.PARAMETERNAME || '').split(';'), values = String(p.PARAMETERVALUE || '').split(';');
      const at = names.findIndex(name => /gust|böe/i.test(name)), figures = at >= 0 ? (values[at] || '').match(/\d+(\.\d+)?/g) : null;
      return {event: String(p.EVENT || ''), headline: String(p.HEADLINE || ''), severity: String(p.SEVERITY || ''), group: String(p.EC_GROUP || ''), onsetMs: Date.parse(p.ONSET || p.EFFECTIVE), expiresMs: Date.parse(p.EXPIRES), gustKmh: figures ? Math.min(...figures.map(Number)) : null};
    }).filter(item => item.headline && Number.isFinite(item.onsetMs));
  }
  // Raises the gusts of the weather series to the warned gust in the hours a warning covers (hourly forecast
  // gusts smooth thunderstorm outflows away). Only the unfavourable scenario uses gusts.
  function warnedSeries(series, warnings) {
    const gusty = (warnings || []).filter(item => item.gustKmh > 0);
    if (!gusty.length) return series;
    return series.map(sample => {
      let gust = Number.isFinite(sample.gust) ? sample.gust : sample.wind;
      for (const item of gusty) if (sample.time >= item.onsetMs - 1800000 && sample.time <= (Number.isFinite(item.expiresMs) ? item.expiresMs : Infinity)) gust = Math.max(gust, item.gustKmh);
      return gust > (Number.isFinite(sample.gust) ? sample.gust : sample.wind) ? {...sample, gust, warned: true} : sample;
    });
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
  // Arable land carries fuel only while crops are ripe or stubble remains (June to September).
  // `choice` = 'auto' | 'yes' | 'no'.
  function cropsBurn(choice, startMs) {
    if (choice !== 'auto') return choice === 'yes';
    const month = Number(new Date(startMs).toLocaleString('en-US', {timeZone: 'Europe/Berlin', month: 'numeric'}));
    return month >= 6 && month <= 9;
  }
  // origin = {lon, lat, radiusM?} or {lon, lat, geometry: Polygon | MultiPolygon}.
  function ignitionCells(grid, origin) {
    if (origin.geometry) {
      const mask = new Uint8Array(grid.size), polygons = origin.geometry.type === 'Polygon' ? [origin.geometry.coordinates] : origin.geometry.coordinates;
      for (const rings of polygons) spread.rasterize(grid, mask, rings, 1);
      const cells = []; for (let k = 0; k < mask.length; k++) if (mask[k]) cells.push(k);
      if (cells.length) return cells;
    }
    return spread.cellsInCircle(grid, origin.lon, origin.lat, origin.radiusM || 0);
  }
  /* context = {origin, hours: {[scenario.key]: scenarioHours(...)}, horizonMin, forest (4 | 5: class
     that mapped forest takes where no forest-type map answers), crops (boolean), fuel ('auto' or a
     uniform cover class), loadCover(grid) → {areas, places, routes, barriers},
     loadElevation(grid) → Float32Array of metres, loadForestType(grid) (optional) → Uint8Array per
     cell: 4 broadleaf, 5 conifer or mixed, 0 unknown, lines (optional; drawn containment lines
     [{widthM, lines}]), onFallback(kind) (optional; 'cover', 'terrain' or 'forest' when a loader
     failed), pause() (optional; lets a page stay responsive between runs), maxHalfM (optional;
     default 10 km)}. */
  async function scenarioPass(context, scenario, half) {
    const {origin} = context, grid = spread.createGrid(origin.lat, origin.lon, half, clamp(2 * half / 200, 15, 100));
    const classes = new Uint8Array(grid.size).fill(context.fuel === 'auto' ? 1 : Number(context.fuel));
    let places = [], routes = [], land = {}, mapped = [], forestShare = null;
    if (context.fuel === 'auto') {
      // The vector tiles carry no leaf type: a forest-type map decides where it answers, the caller's choice elsewhere.
      try {
        const cover = await context.loadCover(grid);
        for (const area of cover.areas) spread.rasterize(grid, classes, area.lines, area.cover === 5 ? context.forest : area.cover);
        places = cover.places; routes = cover.routes; mapped = cover.barriers || [];
        if (scenario.forestMap && context.loadForestType) {
          try {
            const types = await context.loadForestType(grid);
            let forest = 0, typed = 0;
            // Hindcast only (context.preFireForest): the forest map shows the stand before a fire that
            // today's map shows as heath, scrub or grassland (validation/hindcast/PROTOCOL.md).
            for (let k = 0; k < grid.size; k++) {
              if (classes[k] === 4 || classes[k] === 5) { forest++; if (types[k]) { classes[k] = types[k]; typed++; } }
              else if (context.preFireForest && (classes[k] === 1 || classes[k] === 3) && types[k]) classes[k] = types[k];
            }
            forestShare = forest ? typed / forest : null;
          } catch (error) { context.onFallback?.('forest', error); }
        }
      }
      catch (error) { classes.fill(context.forest); context.onFallback?.('cover', error); }
    }
    try { land = spread.terrain(grid, await context.loadElevation(grid)); }
    catch (error) { context.onFallback?.('terrain', error); }
    const fuels = {...scenario.fuels, 2: context.crops ? scenario.fuels[2] : 0, 6: scenario.fuels[6] ?? scenario.fuels[3]}, fuel = Uint8Array.from(classes, value => fuels[value] || 0), parts = [];
    const lines = context.lines || [], skip = new Set(scenario.ignoreBarriers || []), kept = mapped.filter(barrier => !skip.has(barrier.kind));
    const barriers = scenario.barriers ? spread.barrierIndex(grid, [...kept, ...lines]) : null;
    for (const offset of scenario.offsets) {
      parts.push(spread.simulate({grid, fuel, ...land, ignition: ignitionCells(grid, origin), hours: context.hours[scenario.key], horizonMin: context.horizonMin, shelteredFactor: scenario.shelteredFactor, windOffsetDeg: offset, crown: scenario.crown, barriers, spotting: scenario.spotting || null}));
      if (context.pause) await context.pause();
    }
    const centre = parts[Math.floor(parts.length / 2)], arrival = spread.envelope(parts.map(part => part.arrival));
    // Behaviour at the front as it passes each cell: local speed, flame length and attack class.
    const front = spread.behaviour({grid, fuel, ...land, hours: context.hours[scenario.key], shelteredFactor: scenario.shelteredFactor, crown: scenario.crown}, arrival);
    return {grid, classes, fuel, half, places, routes, arrival, front, start: centre.start, burnableIgnition: centre.burnableIgnition, maxFlameM: Math.max(...parts.map(part => part.maxFlameM)), crownFire: parts.some(part => part.crownFire), reachedEdge: parts.some(part => part.reachedEdge),
      barrierCount: kept.length, lineCount: lines.length, held: centre.held, spots: Math.max(...parts.map(part => part.spots)), crownSpots: Math.max(...parts.map(part => part.crownSpots)), spotCells: centre.spotCells, forestShare};
  }
  // Each scenario gets its own grid: a slow surface fire is resolved finely, a fast run widely.
  async function scenarioRun(context, scenario) {
    const radius = context.origin.radiusM || context.origin.extentM || 0, limit = context.maxHalfM || 10000;
    let pass = await scenarioPass(context, scenario, clamp(1.25 * potentialReach(context.hours[scenario.key], scenario) + radius + 300, 1500, limit));
    const reach = spread.summary(pass.grid, pass.arrival, context.horizonMin, context.origin.lon, context.origin.lat).reachM;
    if (reach + radius < .35 * pass.half && pass.half > 1000) {
      const finer = await scenarioPass(context, scenario, clamp(2 * reach + radius + 400, 1000, pass.half));
      if (!finer.reachedEdge) pass = finer;
    }
    return pass;
  }
  // Default forces for the suppression reading, also the fixed standard response of the hindcast
  // (validation/hindcast/README.md): two engines 15 minutes after the start, six more after an hour.
  const FORCES = {groups: [{kind: 'engine', count: 2, atMin: 15}, {kind: 'engine', count: 6, atMin: 60}, {kind: 'crew', count: 0, atMin: 120}]};
  // Third reading: the base run with fire-fighting (spread.contain). Never replaces the unsuppressed runs.
  function suppressionRun(run, plan, horizonMin) {
    const result = spread.contain(run.grid, run.arrival, run.fuel, run.front, plan, horizonMin);
    return {...result, grid: run.grid, plan};
  }
  const api = {BASE, WORST, SPOTTING, FORCES, liveFuelOf, suppressionRun, readWarnings, warnedSeries, scenarioHours, potentialReach, cropsBurn, ignitionCells, scenarioPass, scenarioRun};
  if (node) module.exports = api; else root.IgnisScenarios = api;
})(typeof window !== 'undefined' ? window : globalThis);
