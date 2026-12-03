/* Vegetation state from satellite: relative greenness after Burgan & Hartford (1993) from the MODIS
   Terra NDVI composites that NASA GIBS serves as map tiles (open, no key, CORS allowed), and live fuel
   moisture and curing from it after Burgan, Klaver & Klaver (1998) and Scott & Burgan (2005). A model
   input describing the area around the start point, not a fuel survey. */
(function(root) {
  'use strict';
  const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
  // Current state: 16-day composite (MOD13A1, 500 m), drawn at zoom 8. Record: monthly composites, zoom 7.
  const LAYERS = {current: {name: 'MODIS_Terra_L3_NDVI_16Day', matrix: 'GoogleMapsCompatible_Level9', zoom: 8}, record: {name: 'MODIS_Terra_L3_NDVI_Monthly', matrix: 'GoogleMapsCompatible_Level7', zoom: 7}};
  const RECORD_MONTHS = 24, DAY = 86400000;
  // Composites appear some days to weeks after their period ends; asking earlier only yields HTTP 404.
  const LATENCY_DAYS = {current: 12, record: 40};
  // Months the GIBS capabilities list no monthly composite for (checked 3 December 2026).
  const MISSING_MONTHS = new Set(['2025-04-01']);
  // GIBS colour map MODIS_L3_NDVI (https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_L3_NDVI.xml):
  // packed RGB → NDVI at the middle of its class (classes of 0.005 to 0.01). Fill and NDVI ≤ 0 are transparent.
  const COLOURS = new Map('15854828:0.0026,15854829:0.0076,15722471:0.0126,15722472:0.0176,15524578:0.0226,15524579:0.0276,14866648:0.0326,14866649:0.0376,14801364:0.0426,14801365:0.0476,14736082:0.0526,14736083:0.0576,14538187:0.0626,14538188:0.0676,15064013:0.0726,15064014:0.0776,14799557:0.0826,14799558:0.0876,14667457:0.0926,14667458:0.0976,14535100:0.1026,14535101:0.1076,14140595:0.1126,14140596:0.1176,13746347:0.1226,13746348:0.1276,13482654:0.1326,13482655:0.1376,13153701:0.1426,13153702:0.1476,12628118:0.1526,12628119:0.1576,12168091:0.1626,12168092:0.1676,11838869:0.1726,11838870:0.1776,11575182:0.1826,11575183:0.1876,11574153:0.1926,11574154:0.1976,11638915:0.2026,11638916:0.2076,11572605:0.2126,11572606:0.2176,11571832:0.2226,11571833:0.2276,11308403:0.2326,11308404:0.2376,11110766:0.2426,11110767:0.2476,10847336:0.2526,10847337:0.2576,10584163:0.2626,10584164:0.2676,10320990:0.2726,10320991:0.2776,10120793:0.2826,10120794:0.2876,9853510:0.2926,9853511:0.2976,12574327:0.3038,12574328:0.3114,11587432:0.3188,11587433:0.3264,10996811:0.3338,10996812:0.3414,10798653:0.3488,10798654:0.3564,10534960:0.3639,10534961:0.3713,9878048:0.3789,9878049:0.3863,9418517:0.3939,9418518:0.4013,8893194:0.4089,8893195:0.4163,8433669:0.4238,8433670:0.4314,7908608:0.4388,7908609:0.4464,7252480:0.4538,7252481:0.4614,6596096:0.4688,6596097:0.4764,6136576:0.4839,6136577:0.4913,5677312:0.4989,5677313:0.5064,5412864:0.5138,5412865:0.5213,5478144:0.5289,5478145:0.5363,5149696:0.5438,5149697:0.5514,4755456:0.5589,4755457:0.5664,4427008:0.5738,4427009:0.5814,4098560:0.5888,4098561:0.5963,3770112:0.6051,3770113:0.6151,3375872:0.6251,3375873:0.6351,3047424:0.6451,3047425:0.6551,2718976:0.6651,2718977:0.6751,2193408:0.6851,2193409:0.6951,1930496:0.7051,1930497:0.7151,1667840:0.7251,1667841:0.7351,1207808:0.7451,1207809:0.7551,682240:0.7651,682241:0.7751,550656:0.7851,550657:0.7951,353280:0.8051,353281:0.8151,25600:0.8251,25601:0.8351,24576:0.8451,24577:0.8551,23040:0.8651,23041:0.8751,21504:0.8851,21505:0.8951,18432:0.9051,18433:0.9151,15360:0.9251,15361:0.9351,13824:0.9451,13825:0.9551,9216:0.9651,9217:0.9751,6144:0.9851,6145:0.9951'.split(',').map(pair => pair.split(':').map(Number)));
  const PALETTE = [...COLOURS].map(([rgb, value]) => [rgb >> 16, (rgb >> 8) & 255, rgb & 255, value]);
  // NDVI of one RGBA pixel; null where transparent or not a colour of the map (nearest colour within 8 levels).
  function ndviOf(r, g, b, a) {
    if (a < 128) return null;
    const exact = COLOURS.get((r << 16) | (g << 8) | b);
    if (exact !== undefined) return exact;
    let best = null, distance = 8 * 8 * 3;
    for (const entry of PALETTE) { const d = (entry[0] - r) ** 2 + (entry[1] - g) ** 2 + (entry[2] - b) ** 2; if (d < distance) { distance = d; best = entry[3]; } }
    return best;
  }
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  // 16-day periods start on day 1, 17, 33, ... of each year. The composite used is the latest whose
  // 16 days end before the start day, so that a past fire never sees its own scar; `back` steps further
  // back (the newest period is published some days after it ends).
  function currentPeriod(startMs, back = 0, nowMs = Infinity) {
    const day = Date.UTC(new Date(startMs).getUTCFullYear(), new Date(startMs).getUTCMonth(), new Date(startMs).getUTCDate());
    const periods = [];
    for (const year of [new Date(day).getUTCFullYear() - 1, new Date(day).getUTCFullYear()]) for (let k = 0; k < 23; k++) periods.push(Date.UTC(year, 0, 1) + 16 * k * DAY);
    const usable = periods.filter(first => first + 16 * DAY <= day && first + (16 + LATENCY_DAYS.current) * DAY <= nowMs);
    return iso(usable[usable.length - 1 - back]);
  }
  // Monthly composites of the `RECORD_MONTHS` months before the month of the start that are published
  // by `nowMs` (a month's composite appears weeks after it ends) and not missing from the record.
  function recordMonths(startMs, nowMs = Infinity) {
    const date = new Date(startMs), months = [];
    for (let k = RECORD_MONTHS; k >= 1; k--) {
      const first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - k, 1), end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - k + 1, 1);
      if (end + LATENCY_DAYS.record * DAY <= nowMs && !MISSING_MONTHS.has(iso(first))) months.push(iso(first));
    }
    return months;
  }
  const tileXY = (lon, lat, zoom) => { const k = 2 ** zoom, r = lat * Math.PI / 180; return [(lon + 180) / 360 * k, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * k]; };
  const tileUrl = (layer, date, zoom, x, y) => `${GIBS}${layer.name}/default/${date}/${layer.matrix}/${zoom}/${y}/${x}.png`;
  // Sample points on a 250 m lattice within `radiusM` of (lon, lat).
  function samplePoints(lon, lat, radiusM, stepM = 250) {
    const points = [], kx = 111195 * Math.cos(lat * Math.PI / 180), n = Math.floor(radiusM / stepM);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) * stepM <= radiusM) points.push([lon + i * stepM / kx, lat + j * stepM / 111195]);
    return points;
  }
  /* Relative greenness around a point. loadTile(url) → {width, height, data: RGBA bytes} or null when
     the provider has no tile (404). Returns {greenness 0-1, ndvi, samples, composite, months} or throws
     when the composites give too few usable pixels. Greenness per pixel is (NDVI − record minimum) /
     (record maximum − record minimum) over the monthly composites of the preceding two years
     (Burgan & Hartford 1993); the area value is the median over pixels that are vegetated at least
     part of the year (record maximum ≥ 0.3) and vary by at least 0.1. */
  async function greenness(lon, lat, startMs, loadTile, radiusM = 3000, nowMs = Date.now()) {
    const points = samplePoints(lon, lat, radiusM), cache = new Map();
    const tileOf = async (layer, date, zoom, x, y) => {
      const url = tileUrl(layer, date, zoom, x, y);
      if (!cache.has(url)) cache.set(url, loadTile(url).catch(() => null));
      return cache.get(url);
    };
    const sample = async (layer, date) => {
      const zoom = layer.zoom, values = [];
      for (const [plon, plat] of points) {
        const [x, y] = tileXY(plon, plat, zoom), tx = Math.floor(x), ty = Math.floor(y), tile = await tileOf(layer, date, zoom, tx, ty);
        if (!tile) { values.push(null); continue; }
        const px = Math.min(tile.width - 1, Math.floor((x - tx) * tile.width)), py = Math.min(tile.height - 1, Math.floor((y - ty) * tile.height)), o = (py * tile.width + px) * 4;
        values.push(ndviOf(tile.data[o], tile.data[o + 1], tile.data[o + 2], tile.data[o + 3]));
      }
      return values;
    };
    let composite = null, current = null;
    for (let back = 0; back < 3 && !current; back++) {
      const date = currentPeriod(startMs, back, nowMs), values = await sample(LAYERS.current, date);
      if (values.filter(value => value !== null).length >= points.length / 4) { composite = date; current = values; }
    }
    if (!current) throw new Error('No recent vegetation composite');
    const months = recordMonths(startMs, nowMs), record = await Promise.all(months.map(month => sample(LAYERS.record, month)));
    const used = months.filter((month, k) => record[k].some(value => value !== null));
    if (used.length < 12) throw new Error('Vegetation record too short');
    const ratios = [], ndvis = [];
    points.forEach((point, k) => {
      const series = record.map(values => values[k]).filter(value => value !== null);
      if (current[k] === null || series.length < 12) return;
      const low = Math.min(...series), high = Math.max(...series);
      if (high < .3 || high - low < .1) return;
      ratios.push(Math.min(1, Math.max(0, (current[k] - low) / (high - low)))); ndvis.push(current[k]);
    });
    if (ratios.length < 10) throw new Error('Too few vegetated pixels');
    const median = values => { const sorted = [...values].sort((a, b) => a - b), m = sorted.length >> 1; return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2; };
    return {greenness: Math.round(median(ratios) * 100) / 100, ndvi: Math.round(median(ndvis) * 1000) / 1000, samples: ratios.length, composite, compositeEnd: iso(Date.parse(composite) + 15 * DAY), months: used.length, source: 'NASA GIBS, MODIS Terra NDVI (MOD13A1 16-day, MOD13A3 monthly)'};
  }
  /* Live fuel moisture (percent) and herbaceous curing (0-1) from relative greenness g (0-1).
     Burgan, Klaver & Klaver (1998) take g as the share of the live load that is still live; Scott &
     Burgan (2005) move live herbaceous load to dead in proportion (120 − M_herb) / 90, fully cured at
     30 % and green from 120 %. Both agree for M_herb = 30 + 90 g, cured share 1 − g. Live woody moisture
     spans the "very low" to "high" scenarios of Scott & Burgan (60 to 150 %): M_woody = 60 + 90 g. */
  function liveFuel(g) {
    const value = Math.min(1, Math.max(0, g));
    return {herb: Math.round(30 + 90 * value), woody: Math.round(60 + 90 * value), cured: Math.round((1 - value) * 100) / 100};
  }
  const api = {LAYERS, RECORD_MONTHS, LATENCY_DAYS, MISSING_MONTHS, ndviOf, currentPeriod, recordMonths, tileUrl, samplePoints, greenness, liveFuel};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IgnisVegetation = api;
})(typeof window !== 'undefined' ? window : globalThis);
