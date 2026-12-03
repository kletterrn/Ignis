/* Satellite coverage for the map centre and for single hints: when each fire-detecting satellite last
   scanned the place and scans it next, and the modelled cloud cover at those times. Orbital elements come
   from CelesTrak (no key; kept 12 hours in the browser, CelesTrak asks for no more than one download per
   two hours), cloud cover from the DWD ICON model via Open-Meteo. Cloud cover is a model value, not an
   observed cloud mask. Nothing here confirms or rules out a fire. */
(function() {
  'use strict';
  const passes = window.IgnisPasses, verification = window.IgnisVerification, KEEP = 12 * 3600000, clouds = new Map();
  let elementsPromise = null, elementsNote = '';
  const hhmm = ms => new Date(ms).toLocaleTimeString('de-DE', {timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit'});
  const dayTime = ms => { const today = new Date().toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin'}), day = new Date(ms).toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin'}); return day === today ? hhmm(ms) : `${new Date(ms).toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit'})} ${hhmm(ms)}`; };
  function stored(id) { try { return JSON.parse(localStorage.getItem('ignis-omm-' + id) || 'null'); } catch { return null; } }
  function loadElements() {
    if (!elementsPromise) elementsPromise = (async () => {
      const records = {}, ages = [];
      await Promise.all(passes.SATELLITES.map(async satellite => {
        const cached = stored(satellite.id);
        if (cached && Date.now() - cached.fetched < KEEP) { records[satellite.id] = cached.omm; ages.push(cached.fetched); return; }
        const omm = await fetch(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${satellite.id}&FORMAT=json`, {signal: AbortSignal.timeout(15000)}).then(response => response.ok ? response.json() : null).then(list => Array.isArray(list) ? list[0] : null).catch(() => null);
        if (omm && omm.MEAN_MOTION) { records[satellite.id] = omm; ages.push(Date.now()); try { localStorage.setItem('ignis-omm-' + satellite.id, JSON.stringify({fetched: Date.now(), omm})); } catch { /* not kept */ } }
        else if (cached && Date.now() - cached.fetched < 7 * 86400000) { records[satellite.id] = cached.omm; ages.push(cached.fetched); }
      }));
      const missing = passes.SATELLITES.filter(satellite => !records[satellite.id]).map(satellite => satellite.name);
      window.IgnisHealth?.report('orbits', missing.length < passes.SATELLITES.length, missing.length ? `fehlend: ${missing.join(', ')}` : '');
      elementsNote = missing.length === passes.SATELLITES.length ? 'Bahndaten (CelesTrak) nicht erreichbar · Überflugzeiten unbekannt.' : missing.length ? `Bahndaten fehlen für ${missing.join(', ')}.` : '';
      if (ages.length && Date.now() - Math.min(...ages) > 2 * 86400000) elementsNote += ' Bahndaten älter als zwei Tage · Zeiten ungenauer.';
      return records;
    })();
    return elementsPromise;
  }
  // Hourly modelled cloud cover (%) around a place, two days back and two ahead; null when unavailable.
  function cloudSeries(lat, lon) {
    const key = `${lat.toFixed(1)}|${lon.toFixed(1)}|${Math.floor(Date.now() / 3600000)}`;
    if (!clouds.has(key)) clouds.set(key, fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=cloud_cover&past_days=2&forecast_days=2&timezone=UTC`, {signal: AbortSignal.timeout(15000)})
      .then(response => response.ok ? response.json() : null).then(data => data?.hourly?.time ? data.hourly.time.map((time, k) => [Date.parse(time + ':00Z'), data.hourly.cloud_cover[k]]) : null).catch(() => null));
    return clouds.get(key);
  }
  const cloudAt = (series, ms) => { if (!series) return null; let best = null; for (const [time, value] of series) if (Math.abs(time - ms) <= 1800000 && Number.isFinite(value)) best = value; return best; };
  async function coverage(lat, lon, now = Date.now()) {
    const [records, series] = await Promise.all([loadElements(), cloudSeries(lat, lon)]);
    const {past, future} = passes.schedule(records, lat, lon, now, 24, 24);
    const withCloud = list => list.map(pass => ({...pass, cloud: cloudAt(series, pass.time)}));
    return {past: withCloud(past), future: withCloud(future), note: elementsNote, cloudKnown: Boolean(series)};
  }
  const describe = (pass, named = true) => `${named ? pass.satellite + ' ' : ''}${dayTime(pass.time)} Uhr${pass.night ? ' (Nacht)' : ''}${pass.edge ? ' · Streifenrand' : ''}${pass.cloud != null ? ` · Bewölkung ${Math.round(pass.cloud)} %` : ''}`;
  // Panel under the map: last and next scan of the map centre per satellite.
  async function renderPanel(lat, lon) {
    const box = document.getElementById('coverage');
    if (!box) return;
    try {
      const data = await coverage(lat, lon), last = new Map(), next = new Map();
      for (const pass of data.past) last.set(pass.satellite, pass);
      for (const pass of [...data.future].reverse()) next.set(pass.satellite, pass);
      const title = document.createElement('strong'); title.textContent = `Satellitenüberflüge über der Kartenmitte (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
      const lines = document.createElement('ul');
      for (const satellite of passes.SATELLITES) {
        if (!last.has(satellite.name) && !next.has(satellite.name)) continue;
        const item = document.createElement('li'), a = last.get(satellite.name), b = next.get(satellite.name);
        item.textContent = `${satellite.name} (${satellite.sensor}): zuletzt ${a ? describe(a, false) : 'nicht in 24 Std.'} · nächster ${b ? describe(b, false) : 'nicht in 24 Std.'}`;
        lines.append(item);
      }
      const note = document.createElement('p');
      note.textContent = `Bewölkung: Modellwert (DWD ICON über Open-Meteo), kein beobachtetes Wolkenbild; über etwa 70 % ist ein Feuer für den Satelliten oft verdeckt. Hinweise erscheinen frühestens 1 bis 3 Std. nach dem Überflug (NASA-Verarbeitung) plus Abrufabstand. Kleine, kühle oder kurze Feuer sieht auch ein freier Überflug nicht.${data.cloudKnown ? '' : ' Bewölkung derzeit nicht abrufbar.'} ${data.note}`.trim();
      box.replaceChildren(title, lines, note);
    } catch { box.textContent = 'Überflugzeiten derzeit nicht berechenbar.'; }
  }
  // Trust picture for one hint: persistence over overpasses and later scans of the place without a hint.
  async function trust(observation, observations, shownFeeds) {
    const lat = Number(observation.latitude), lon = Number(observation.longitude), detected = Date.parse(observation.acquired_at || String(observation.detected_at).replace(' UTC', 'Z').replace(' ', 'T'));
    const data = await coverage(lat, lon).catch(() => null), series = await cloudSeries(lat, lon);
    const later = data ? data.past.filter(pass => pass.time > detected && shownFeeds.has(pass.feed)) : [];
    const state = verification.trustState(observation, observations, later);
    return {...state, cloudAtDetection: cloudAt(series, detected), next: data?.future.find(pass => shownFeeds.has(pass.feed)) || null, note: data?.note || ''};
  }
  window.IgnisCoverage = {coverage, renderPanel, trust, describe};
})();
