/* When the fire-detecting satellites pass over a place: orbits from published mean elements (CelesTrak
   OMM, no key), propagated with the secular J2 perturbation. Accurate to well under a minute of pass time
   for elements a day or two old; good enough to say when a place was last and will next be scanned, not
   for anything that needs a precise orbit. A pass means the place lies inside the scan swath; clouds,
   the scan angle and small or cool fires still decide whether a fire there is detected. */
(function(root) {
  'use strict';
  const MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3, RAD = Math.PI / 180, DAY = 86400000;
  // Satellites behind the four FIRMS feeds; half swath on the ground in km (VIIRS 3,040 km, MODIS 2,330 km).
  const SATELLITES = [
    {id: 54234, name: 'NOAA-21', sensor: 'VIIRS', feed: 'VIIRS_NOAA21_NRT', satellite: ['N21', 'NOAA-21', 'N'], halfSwathKm: 1520},
    {id: 43013, name: 'NOAA-20', sensor: 'VIIRS', feed: 'VIIRS_NOAA20_NRT', satellite: ['N20', 'NOAA-20', '1'], halfSwathKm: 1520},
    {id: 37849, name: 'Suomi-NPP', sensor: 'VIIRS', feed: 'VIIRS_SNPP_NRT', satellite: ['N', 'Suomi NPP', 'SNPP'], halfSwathKm: 1520},
    {id: 27424, name: 'Aqua', sensor: 'MODIS', feed: 'MODIS_NRT', satellite: ['Aqua', 'A'], halfSwathKm: 1165},
    {id: 25994, name: 'Terra', sensor: 'MODIS', feed: 'MODIS_NRT', satellite: ['Terra', 'T'], halfSwathKm: 1165}
  ];
  // OMM JSON record (CelesTrak gp.php?FORMAT=json) → mean elements with secular rates.
  function elements(omm) {
    const epoch = Date.parse(String(omm.EPOCH).replace(/Z?$/, 'Z')), n = Number(omm.MEAN_MOTION) * 2 * Math.PI / 86400; // rad/s
    const e = Number(omm.ECCENTRICITY), i = Number(omm.INCLINATION) * RAD;
    if (!(Number.isFinite(epoch) && n > 0 && e >= 0 && e < 1 && Number.isFinite(i))) throw new Error('Invalid orbital elements');
    const a = Math.cbrt(MU / (n * n)), p = a * (1 - e * e), k = 1.5 * J2 * (RE / p) ** 2 * n, c = Math.cos(i);
    return {epoch, n, e, i, a, raan: Number(omm.RA_OF_ASC_NODE) * RAD, argp: Number(omm.ARG_OF_PERICENTER) * RAD, m0: Number(omm.MEAN_ANOMALY) * RAD,
      ndot: Number(omm.MEAN_MOTION_DOT || 0) * 2 * Math.PI / 86400 / 86400, // rad/s² (OMM gives n-dot/2 in rev/day²; this is the M(t) term)
      raanRate: -k * c, argpRate: .5 * k * (5 * c * c - 1), mRate: n + .5 * k * Math.sqrt(1 - e * e) * (3 * c * c - 1)};
  }
  // Greenwich mean sidereal time (rad), IAU 1982.
  function gmst(ms) {
    const t = (ms / DAY + 2440587.5 - 2451545) / 36525;
    const seconds = 67310.54841 + (876600 * 3600 + 8640184.812866) * t + .093104 * t * t - 6.2e-6 * t * t * t;
    return ((seconds % 86400) / 86400 * 2 * Math.PI + 2 * Math.PI) % (2 * Math.PI);
  }
  // Sub-satellite point (lat, lon in degrees; spherical Earth) and altitude (km) at time `ms`.
  function position(orbit, ms) {
    const dt = (ms - orbit.epoch) / 1000, m = orbit.m0 + orbit.mRate * dt + orbit.ndot * dt * dt;
    let E = m;
    for (let k = 0; k < 8; k++) E -= (E - orbit.e * Math.sin(E) - m) / (1 - orbit.e * Math.cos(E));
    const nu = Math.atan2(Math.sqrt(1 - orbit.e * orbit.e) * Math.sin(E), Math.cos(E) - orbit.e), r = orbit.a * (1 - orbit.e * Math.cos(E));
    const u = orbit.argp + orbit.argpRate * dt + nu, raan = orbit.raan + orbit.raanRate * dt;
    const x = r * (Math.cos(raan) * Math.cos(u) - Math.sin(raan) * Math.sin(u) * Math.cos(orbit.i)), y = r * (Math.sin(raan) * Math.cos(u) + Math.cos(raan) * Math.sin(u) * Math.cos(orbit.i)), z = r * Math.sin(u) * Math.sin(orbit.i);
    const lon = Math.atan2(y, x) - gmst(ms);
    return {lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: ((lon / RAD + 540) % 360) - 180, altitudeKm: r - RE};
  }
  function groundKm(lat1, lon1, lat2, lon2) {
    const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  // Passes over (lat, lon) between fromMs and toMs: {time (closest approach), offNadirKm, edge (outer
  // third of the swath, where pixels are large and small fires are missed more often), night}.
  function passes(orbit, satellite, lat, lon, fromMs, toMs, stepMs = 20000) {
    const found = [];
    let inside = null;
    for (let t = fromMs; t <= toMs + stepMs; t += stepMs) {
      const p = position(orbit, t), d = groundKm(lat, lon, p.lat, p.lon);
      if (d <= satellite.halfSwathKm && t <= toMs) { if (!inside || d < inside.offNadirKm) inside = {time: t, offNadirKm: d}; }
      else if (inside) {
        // Refine the closest approach to a second.
        let low = inside.time - stepMs, high = inside.time + stepMs;
        for (let k = 0; k < 30; k++) { const a = low + (high - low) / 3, b = high - (high - low) / 3; if (groundKm(lat, lon, position(orbit, a).lat, position(orbit, a).lon) < groundKm(lat, lon, position(orbit, b).lat, position(orbit, b).lon)) high = b; else low = a; }
        const time = Math.round((low + high) / 2000) * 1000, sub = position(orbit, time), offNadirKm = groundKm(lat, lon, sub.lat, sub.lon);
        found.push({satellite: satellite.name, sensor: satellite.sensor, feed: satellite.feed, time, offNadirKm: Math.round(offNadirKm), edge: offNadirKm > satellite.halfSwathKm * 2 / 3, night: solarElevation(lat, lon, time) < 0});
        inside = null;
      }
    }
    return found;
  }
  // Solar elevation (degrees), low-precision (NOAA approximation), to tell day and night overpasses apart.
  function solarElevation(lat, lon, ms) {
    const d = ms / DAY - 10957.5, g = (357.529 + .98560028 * d) * RAD, q = 280.459 + .98564736 * d, L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, eps = (23.439 - 3.6e-7 * d) * RAD;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(eps) * Math.sin(L)), ha = gmst(ms) + lon * RAD - ra;
    return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha)) / RAD;
  }
  // Last pass before and next passes after `nowMs` for every satellite with elements; `records` = {[norad id]: OMM}.
  function schedule(records, lat, lon, nowMs, hoursBack = 24, hoursAhead = 24) {
    const all = [];
    for (const satellite of SATELLITES) {
      const omm = records[satellite.id];
      if (!omm) continue;
      try { all.push(...passes(elements(omm), satellite, lat, lon, nowMs - hoursBack * 3600000, nowMs + hoursAhead * 3600000)); } catch { /* skip a satellite with broken elements */ }
    }
    all.sort((a, b) => a.time - b.time);
    return {past: all.filter(pass => pass.time <= nowMs), future: all.filter(pass => pass.time > nowMs)};
  }
  const api = {SATELLITES, elements, gmst, position, passes, schedule, solarElevation, groundKm};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IgnisPasses = api;
})(typeof window !== 'undefined' ? window : globalThis);
