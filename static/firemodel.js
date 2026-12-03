/* Surface fire behaviour after Rothermel (1972) with the Albini (1976) and BEHAVE revisions,
   as documented by Andrews (2018, RMRS-GTR-371). Equations were compared with the BehavePlus V6
   reference case in tests/firemodel.test.cjs. Scenario model only: compared with five German fires
   (validation/hindcast), which is not a validation. */
(function(root) {
  'use strict';
  const PARTICLE_DENSITY = 32, HEAT = 8000, TOTAL_MINERAL = 0.0555, EFFECTIVE_MINERAL = 0.010;
  const TONS_PER_ACRE = 2000 / 43560, SAV_10H = 109, SAV_100H = 30;
  const FT_PER_M = 3.280839895, FTMIN_PER_MPH = 88, KMH_TO_MPH = 0.621371192;
  const CHAINS_PER_HOUR = 60 / 66;
  // Anderson (1982) 13 standard fuel models. Loads in tons/acre, SAV in 1/ft, depth in ft,
  // dead moisture of extinction in percent. `sheltered` marks fuels burning under a canopy.
  const FUEL_MODELS = {
    1: {name: 'Kurzes Gras / abgereifte Halme', d1: .74, d10: 0, d100: 0, herb: 0, woody: 0, sav1: 3500, savLive: 1500, depth: 1, mx: 12},
    2: {name: 'Lichter Wald mit Gras- und Krautschicht', d1: 2, d10: 1, d100: .5, herb: .5, woody: 0, sav1: 3000, savLive: 1500, depth: 1, mx: 15},
    3: {name: 'Hohes Gras', d1: 3.01, d10: 0, d100: 0, herb: 0, woody: 0, sav1: 1500, savLive: 1500, depth: 2.5, mx: 25},
    4: {name: 'Hohes dichtes Gebüsch', d1: 5.01, d10: 4.01, d100: 2, herb: 0, woody: 5.01, sav1: 2000, savLive: 1500, depth: 6, mx: 20},
    5: {name: 'Heide / niedriges Gebüsch', d1: 1, d10: .5, d100: 0, herb: 0, woody: 2, sav1: 2000, savLive: 1500, depth: 2, mx: 20},
    6: {name: 'Ruhendes Gebüsch', d1: 1.5, d10: 2.5, d100: 2, herb: 0, woody: 0, sav1: 1750, savLive: 1500, depth: 2.5, mx: 25},
    7: {name: 'Immergrünes Gebüsch', d1: 1.13, d10: 1.87, d100: 1.5, herb: 0, woody: .37, sav1: 1750, savLive: 1550, depth: 2.5, mx: 40},
    8: {name: 'Laubwald · kompakte Streu', d1: 1.5, d10: 1, d100: 2.5, herb: 0, woody: 0, sav1: 2000, savLive: 1500, depth: .2, mx: 30, sheltered: true},
    9: {name: 'Nadelwald · lockere Streu', d1: 2.92, d10: .41, d100: .15, herb: 0, woody: 0, sav1: 2500, savLive: 1500, depth: .2, mx: 25, sheltered: true},
    10: {name: 'Wald mit Unterwuchs', d1: 3.01, d10: 2, d100: 5.01, herb: 0, woody: 2, sav1: 2000, savLive: 1500, depth: 1, mx: 25, sheltered: true},
    11: {name: 'Leichter Schlagabraum', d1: 1.5, d10: 4.51, d100: 5.51, herb: 0, woody: 0, sav1: 1500, savLive: 1500, depth: 1, mx: 15},
    12: {name: 'Mittlerer Schlagabraum', d1: 4.01, d10: 14.03, d100: 16.53, herb: 0, woody: 0, sav1: 1500, savLive: 1500, depth: 2.3, mx: 20},
    13: {name: 'Schwerer Schlagabraum', d1: 7.01, d10: 23.04, d100: 28.05, herb: 0, woody: 0, sav1: 1500, savLive: 1500, depth: 3, mx: 25}
  };

  // Moisture inputs are percent of oven-dry weight: {d1,d10,d100,herb,woody}.
  function fuelBed(modelId, moisture) {
    const model = FUEL_MODELS[modelId];
    if (!model) throw new Error('Unknown fuel model ' + modelId);
    for (const key of ['d1', 'd10', 'd100', 'herb', 'woody']) {
      if (!Number.isFinite(moisture[key]) || moisture[key] < 0 || moisture[key] > 400) throw new Error('Invalid fuel moisture ' + key);
    }
    // Curing (Scott & Burgan 2005, dynamic models): the cured share of the herbaceous load burns as dead
    // fuel with the herbaceous surface-to-volume ratio and the 1 h moisture.
    const cured = moisture.cured === undefined ? 0 : moisture.cured;
    if (!(cured >= 0 && cured <= 1)) throw new Error('Invalid curing');
    const particle = (load, sav, m, live) => ({load: load * TONS_PER_ACRE, sav, m: m / 100, live});
    const particles = [particle(model.d1, model.sav1, moisture.d1, false), particle(model.d10, SAV_10H, moisture.d10, false), particle(model.d100, SAV_100H, moisture.d100, false), particle(model.herb * cured, model.savLive, moisture.d1, false), particle(model.herb * (1 - cured), model.savLive, moisture.herb, true), particle(model.woody, model.savLive, moisture.woody, true)].filter(p => p.load > 0);
    const group = live => {
      const items = particles.filter(p => p.live === live), area = items.reduce((sum, p) => sum + p.sav * p.load / PARTICLE_DENSITY, 0);
      const weighted = fn => area ? items.reduce((sum, p) => sum + p.sav * p.load / PARTICLE_DENSITY / area * fn(p), 0) : 0;
      // Net load uses size-class weights g (Rothermel 1972; Andrews 2018, eq. 59): the area share of all
      // particles in the same size class (SAV ≥ 1200, 192, 96, 48, 16 1/ft). The standard particles each
      // have a class of their own; cured herbaceous fuel shares the finest class with the 1 h fuel.
      const sizeClass = sav => sav >= 1200 ? 0 : sav >= 192 ? 1 : sav >= 96 ? 2 : sav >= 48 ? 3 : sav >= 16 ? 4 : 5;
      const classShare = [0, 0, 0, 0, 0, 0];
      for (const p of items) classShare[sizeClass(p.sav)] += area ? p.sav * p.load / PARTICLE_DENSITY / area : 0;
      const netLoad = items.reduce((sum, p) => sum + classShare[sizeClass(p.sav)] * p.load * (1 - TOTAL_MINERAL), 0);
      return {items, area, sav: weighted(p => p.sav), moisture: weighted(p => p.m), netLoad, sink: weighted(p => Math.exp(-138 / p.sav) * (250 + 1116 * p.m))};
    };
    const dead = group(false), live = group(true), totalArea = dead.area + live.area;
    const load = particles.reduce((sum, p) => sum + p.load, 0), bulk = load / model.depth, beta = bulk / PARTICLE_DENSITY;
    const sigma = (dead.area * dead.sav + live.area * live.sav) / totalArea;
    const betaOptimum = 3.348 * Math.pow(sigma, -.8189), ratio = beta / betaOptimum;
    const gammaMax = Math.pow(sigma, 1.5) / (495 + .0594 * Math.pow(sigma, 1.5)), a = 133 * Math.pow(sigma, -.7913);
    const gamma = gammaMax * Math.pow(ratio, a) * Math.exp(a * (1 - ratio));
    const damping = (m, extinction) => { const r = extinction > 0 ? m / extinction : 1; return r >= 1 ? 0 : Math.max(0, 1 - 2.59 * r + 5.11 * r * r - 3.52 * r * r * r); };
    const mxDead = model.mx / 100;
    let mxLive = 0;
    if (live.area) {
      const fineDead = dead.items.reduce((sum, p) => sum + p.load * Math.exp(-138 / p.sav), 0), fineLive = live.items.reduce((sum, p) => sum + p.load * Math.exp(-500 / p.sav), 0);
      const fineMoisture = dead.items.reduce((sum, p) => sum + p.load * p.m * Math.exp(-138 / p.sav), 0) / fineDead;
      mxLive = Math.max(mxDead, 2.9 * fineDead / fineLive * (1 - fineMoisture / mxDead) - .226);
    }
    const mineral = Math.min(1, .174 * Math.pow(EFFECTIVE_MINERAL, -.19));
    const reaction = gamma * mineral * HEAT * (dead.netLoad * damping(dead.moisture, mxDead) + live.netLoad * damping(live.moisture, mxLive));
    const xi = Math.exp((.792 + .681 * Math.sqrt(sigma)) * (beta + .1)) / (192 + .2595 * sigma);
    const sink = bulk * (dead.area * dead.sink + live.area * live.sink) / totalArea;
    return {
      model: Number(modelId), sheltered: Boolean(model.sheltered), depth: model.depth, reaction,
      r0: sink > 0 ? reaction * xi / sink : 0, // ft/min without wind or slope
      c: 7.47 * Math.exp(-.133 * Math.pow(sigma, .55)), b: .02526 * Math.pow(sigma, .54), e: .715 * Math.exp(-3.59e-4 * sigma),
      ratio, slopeK: 5.275 * Math.pow(beta, -.3), heatPerArea: reaction * 384 / sigma
    };
  }
  function windFactor(bed, midflameFtMin) { return midflameFtMin > 0 ? bed.c * Math.pow(midflameFtMin, bed.b) * Math.pow(bed.ratio, -bed.e) : 0; }
  function slopeFactor(bed, tanSlope) { return bed.slopeK * tanSlope * tanSlope; }
  function effectiveWind(bed, phi) { return phi > 0 ? Math.pow(phi * Math.pow(bed.ratio, bed.e) / bed.c, 1 / bed.b) : 0; }
  // Byram fireline intensity (kW/m) and flame length (m) from rate of spread in ft/min.
  function intensity(bed, rosFtMin) {
    const btu = bed.heatPerArea * rosFtMin / 60;
    return {kwPerM: btu * 3.4592, flameM: btu > 0 ? .45 * Math.pow(btu, .46) / FT_PER_M : 0};
  }
  // Combine wind (blowing toward `windToRad`) and slope (rising toward `upslopeRad`); bearings clockwise from north.
  function spreadVector(bed, midflameFtMin, windToRad, tanSlope, upslopeRad, limitWind) {
    return combine(bed, windFactor(bed, midflameFtMin), windToRad, slopeFactor(bed, tanSlope), upslopeRad, limitWind);
  }
  // Same combination from precomputed wind and slope factors (the grid simulation reuses them).
  function combine(bed, pw, windToRad, ps, upslopeRad, limitWind) {
    const x = pw * Math.sin(windToRad) + ps * Math.sin(upslopeRad), y = pw * Math.cos(windToRad) + ps * Math.cos(upslopeRad);
    let phi = Math.hypot(x, y), wind = effectiveWind(bed, phi);
    // Rothermel's wind limit: effective wind above 0.9 × reaction intensity adds no spread.
    if (limitWind !== false && wind > .9 * bed.reaction) { wind = .9 * bed.reaction; phi = windFactor(bed, wind); }
    const ratio = Math.min(8, 1 + .25 * wind / FTMIN_PER_MPH);
    return {ros: bed.r0 * (1 + phi), direction: phi > 0 ? Math.atan2(x, y) : windToRad, eccentricity: Math.sqrt(ratio * ratio - 1) / ratio, effectiveWind: wind};
  }
  // Rate of spread at angle `theta` from the heading direction, for a fire at the rear focus.
  function directional(ros, eccentricity, theta) { return ros * (1 - eccentricity) / (1 - eccentricity * Math.cos(theta)); }
  // 10 m wind (km/h) to the 20 ft reference height used by the fuel models (ft/min).
  function wind20ft(kmh10m) { return Math.max(0, kmh10m) * KMH_TO_MPH / 1.15 * FTMIN_PER_MPH; }
  // Albini & Baughman (1979) unsheltered adjustment; a fixed factor applies below a canopy.
  function windAdjustment(bed, shelteredFactor) { return bed.sheltered ? shelteredFactor : 1.83 / Math.log((20 + .36 * bed.depth) / (.13 * bed.depth)); }
  // Equilibrium moisture content (Simard 1968), percent.
  function equilibriumMoisture(tempC, humidity) {
    const t = tempC * 9 / 5 + 32, h = Math.min(100, Math.max(0, humidity));
    const value = h < 10 ? .03229 + .281073 * h - .000578 * h * t : h < 50 ? 2.22749 + .160107 * h - .014784 * t : 21.0606 + .005565 * h * h - .00035 * h * t - .483199 * h;
    return Math.max(1, value);
  }
  // Hourly dead fuel moisture by time-lag class. `hours` = [{temp,humidity,rain}] oldest first.
  // Equilibrium targets 1.03 / 1.28 × EMC and 35 % during rain follow NFDRS conventions; the
  // wetting of heavier classes is a stated simplification.
  function deadMoistureSeries(hours) {
    const valid = hours.filter(h => Number.isFinite(h.temp) && Number.isFinite(h.humidity));
    if (!valid.length) throw new Error('Weather series lacks temperature and humidity');
    const mean = valid.reduce((sum, h) => sum + equilibriumMoisture(h.temp, h.humidity), 0) / valid.length;
    let d1 = 1.03 * mean, d10 = 1.28 * mean, d100 = 1.28 * mean, emc = mean;
    return hours.map(h => {
      if (Number.isFinite(h.temp) && Number.isFinite(h.humidity)) emc = equilibriumMoisture(h.temp, h.humidity);
      d1 = 1.03 * emc + (d1 - 1.03 * emc) * Math.exp(-1);
      d10 = 1.28 * emc + (d10 - 1.28 * emc) * Math.exp(-1 / 10);
      d100 = 1.28 * emc + (d100 - 1.28 * emc) * Math.exp(-1 / 100);
      const rain = Number.isFinite(h.rain) ? h.rain : 0;
      if (rain >= .2) { d1 = 35; d10 = Math.min(35, d10 + 3 * rain); d100 = Math.min(35, d100 + .5 * rain); }
      return {d1, d10, d100};
    });
  }
  // Van Wagner (1977) crown-fire initiation threshold, kW/m.
  function crownThreshold(canopyBaseM, foliarMoisture) { return Math.pow(.010 * canopyBaseM * (460 + 25.9 * foliarMoisture), 1.5); }
  // Rothermel (1991) active crown-fire rate (ft/min): 3.34 × fuel model 10 at 40 % of the 20 ft wind.
  function crownRate(moisture, wind20FtMin) {
    const bed = fuelBed(10, moisture);
    return 3.34 * bed.r0 * (1 + windFactor(bed, .4 * wind20FtMin));
  }
  // Maximum spotting distance (m) from a wind-driven surface fire on flat terrain: Albini (1983,
  // RP INT-309) as extended by Chase (1984, RN INT-346), transcribed from BehavePlus (public-domain
  // behave library, spot.cpp). flameM: flame length at the head; wind20FtMin: open wind at 20 ft;
  // coverHeightM: height of the tree cover downwind (0 for open land). An outer limit for where
  // firebrands can start new fires, not a prediction that they do.
  function spotDistance(flameM, wind20FtMin, coverHeightM) {
    const wind = wind20FtMin / FTMIN_PER_MPH, flame = flameM * FT_PER_M;
    if (!(wind > 1e-7 && flame > 1e-7)) return 0;
    const f = 322 * Math.pow(.474 * wind, -1.01), byram = Math.pow(flame / .45, 1 / .46), lofted = 1.055 * Math.sqrt(f * byram);
    const cover = Math.max(Math.max(0, coverHeightM) * FT_PER_M, 2.2 * Math.pow(lofted, .337) - 4);
    if (!(cover > 1e-7)) return 0;
    const miles = .000718 * wind * Math.sqrt(cover) * (.362 + Math.sqrt(lofted / cover) / 2 * Math.log(lofted / cover)) + .000278 * wind * Math.pow(lofted, .643);
    return Math.max(0, miles) * 1609.344;
  }
  // Maximum spotting distance (m) from torching trees on flat terrain: Albini (1979, GTR INT-56),
  // transcribed from BehavePlus (public-domain behave library, spot.cpp, calculateSpottingDistanceFromTorchingTrees).
  // tree = {flameA, flameB, durationA, durationB}: species coefficients (default lodgepole pine, the
  // nearest of Albini's species to Scots pine), dbhCm, heightM, count (trees torching together).
  // coverHeightM: tree cover downwind (closed canopy). An outer limit, not a prediction.
  const TORCHING_PINE = {flameA: 12.9, flameB: .453, durationA: 12.6, durationB: -.256};
  function torchingSpotDistance(wind20FtMin, coverHeightM, tree) {
    const wind = wind20FtMin / FTMIN_PER_MPH, species = {...TORCHING_PINE, ...tree}, dbh = species.dbhCm / 2.54, height = species.heightM * FT_PER_M, count = species.count;
    if (!(wind > 1e-7 && dbh > 1e-7 && count >= 1 && height > 0)) return 0;
    const flame = species.flameA * Math.pow(dbh, species.flameB) * Math.pow(count, .4), ratio = height / flame;
    const duration = species.durationA * Math.pow(dbh, species.durationB) * Math.pow(count, -.2);
    const factors = ratio >= 1 ? [4.24, .332] : ratio >= .5 ? [3.64, .391] : duration < 3.5 ? [2.78, .418] : [4.70, 0];
    const lofted = factors[0] * Math.pow(duration, factors[1]) * flame + height / 2;
    const cover = Math.max(Math.max(0, coverHeightM) * FT_PER_M, 2.2 * Math.pow(lofted, .337) - 4);
    if (!(cover > 1e-7)) return 0;
    const miles = .000718 * wind * Math.sqrt(cover) * (.362 + Math.sqrt(lofted / cover) / 2 * Math.log(lofted / cover));
    return Math.max(0, miles) * 1609.344;
  }
  // Fire-suppression interpretation of flame length (Andrews & Rothermel 1982).
  function suppressionClass(flameM) { return flameM < 1.2 ? 1 : flameM < 2.4 ? 2 : flameM < 3.4 ? 3 : 4; }
  const api = {FUEL_MODELS, FT_PER_M, FTMIN_PER_MPH, CHAINS_PER_HOUR, fuelBed, windFactor, slopeFactor, effectiveWind, intensity, spreadVector, combine, directional, wind20ft, windAdjustment, equilibriumMoisture, deadMoistureSeries, crownThreshold, crownRate, spotDistance, TORCHING_PINE, torchingSpotDistance, suppressionClass};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IgnisFireModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
