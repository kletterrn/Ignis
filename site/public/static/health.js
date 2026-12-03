/* System status: every data source the page depends on, whether it answered the last time it was used
   and how old its data are, plus the network state. Collected sources come from the cloud API's health
   record (/api/v1/health); services the browser calls itself report each use here. The status says
   whether data arrived, not whether they are right. */
(function(root) {
  'use strict';
  // Browser services, in the order shown. `use` says what depends on them.
  const SERVICES = {
    weather: {label: 'Wetterprognose (DWD ICON über Open-Meteo)', use: 'Ausbreitungsmodell, Bewölkung bei Überflügen'},
    warnings: {label: 'Amtliche Warnungen (DWD)', use: 'Ausbreitungsmodell: Gewitter- und Sturmböen'},
    terrain: {label: 'Höhenmodell (Terrain Tiles)', use: 'Ausbreitungsmodell, 3D-Gelände'},
    cover: {label: 'Landbedeckung (OpenStreetMap über OpenFreeMap)', use: 'Ausbreitungsmodell: Brennstoff, Orte, Barrieren'},
    forest: {label: 'Waldart (CORINE 2018, BKG)', use: 'Ausbreitungsmodell: Laub- oder Nadelwald'},
    vegetation: {label: 'Bewuchs (NASA GIBS, MODIS-Vegetationsindex)', use: 'Ausbreitungsmodell: Feuchte lebender Pflanzen, abgereiftes Gras'},
    orbits: {label: 'Satellitenbahnen (CelesTrak)', use: 'Überflugzeiten'}
  };
  const FEED_STATE = {connected: 'verbunden', stale: 'veraltet', unavailable: 'nicht erreichbar', configuration_missing: 'nicht eingerichtet'};
  const state = {services: {}, feeds: null, feedsError: false, online: typeof navigator === 'undefined' || navigator.onLine !== false};
  const ageText = ms => { const minutes = Math.max(0, Math.round(ms / 60000)); return minutes < 1 ? 'gerade eben' : minutes < 120 ? `vor ${minutes} Min.` : minutes < 48 * 60 ? `vor ${Math.round(minutes / 60)} Std.` : `vor ${Math.round(minutes / 1440)} Tagen`; };
  function feedLabel(source) {
    if (source.id === 'industrial_context') return 'Industrieabgleich (UBA PRTR, EEA)';
    if (String(source.id).startsWith('weather_')) return `Wetterpunkt ${({north: 'Nord', east: 'Ost', west: 'West', south: 'Süd', central: 'Mitte'})[source.id.slice(8)] || source.id.slice(8)}`;
    return source.label || source.id;
  }
  // Lines for the panel: [{label, ok, text}] — pure, so it can be tested.
  function lines(now = Date.now(), current = state) {
    const out = [];
    out.push({label: 'Internetverbindung', ok: current.online, text: current.online ? 'verbunden' : 'getrennt · angezeigt wird der zuletzt geladene Stand'});
    if (current.feedsError) out.push({label: 'Datendienst Ignis (Satelliten, Wetterpunkte)', ok: false, text: 'nicht erreichbar'});
    for (const source of current.feeds || []) {
      const success = Date.parse(source.last_success_at || ''), ok = source.status === 'connected';
      out.push({label: feedLabel(source), ok, text: `${FEED_STATE[source.status] || source.status}${Number.isFinite(success) ? ` · letzter Erfolg ${ageText(now - success)}` : ' · noch kein Erfolg'}`});
    }
    for (const [id, service] of Object.entries(SERVICES)) {
      const entry = current.services[id];
      out.push({label: service.label, ok: entry ? entry.ok : null, text: entry ? `${entry.ok ? 'erreichbar' : 'nicht erreichbar'} · ${ageText(now - entry.time)}${entry.detail ? ' · ' + entry.detail : ''}` : `noch nicht genutzt · für ${service.use}`});
    }
    return out;
  }
  // One line: network, collected sources that are not current (with the oldest last success), failed browser services.
  function summary(list, now = Date.now(), current = state) {
    if (!current.online) return 'Keine Internetverbindung · angezeigter Stand kann veraltet sein';
    const parts = [], behind = (current.feeds || []).filter(source => source.status !== 'connected');
    if (current.feedsError) parts.push('Datendienst nicht erreichbar');
    if (behind.length) {
      const oldest = Math.min(...behind.map(source => Date.parse(source.last_success_at || '') || 0));
      parts.push(`${behind.length} von ${current.feeds.length} gesammelten Quellen nicht aktuell${oldest ? `, ältester Erfolg ${ageText(now - oldest)}` : ''}`);
    }
    const failed = Object.entries(current.services).filter(([, entry]) => !entry.ok).map(([id]) => SERVICES[id].label.replace(/ \(.*\)$/, ''));
    if (failed.length) parts.push(`nicht erreichbar: ${failed.join(', ')}`);
    return parts.length ? `Systemstatus: ${parts.join(' · ')}` : 'Systemstatus: alle genutzten Quellen aktuell und erreichbar';
  }
  function render() {
    if (typeof document === 'undefined') return;
    const list = lines(), box = document.getElementById('system-list'), head = document.getElementById('system-summary'), banner = document.getElementById('offline-banner');
    if (head) { head.textContent = summary(list); head.parentElement.classList.toggle('system-bad', list.some(item => item.ok === false)); }
    if (box) box.replaceChildren(...list.map(item => { const li = document.createElement('li'), mark = document.createElement('span'); mark.className = 'system-mark ' + (item.ok === true ? 'ok' : item.ok === false ? 'bad' : 'idle'); mark.textContent = item.ok === true ? '●' : item.ok === false ? '▲' : '○'; mark.setAttribute('aria-hidden', 'true'); li.append(mark, ` ${item.label}: ${item.text}`); return li; }));
    if (banner) { banner.hidden = state.online; banner.textContent = state.online ? '' : 'Keine Internetverbindung. Angezeigt wird der zuletzt geladene Stand; neue Satellitendaten, Wetter und Modellrechnungen sind erst nach der Verbindung wieder möglich. Bei Feuer oder Rauch: Notruf 112.'; }
  }
  function report(id, ok, detail) { state.services[id] = {ok: Boolean(ok), time: Date.now(), detail: detail || ''}; render(); }
  function setFeeds(sources) { state.feeds = Array.isArray(sources) ? sources : null; state.feedsError = !Array.isArray(sources); render(); }
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => { state.online = false; render(); });
    window.addEventListener('online', () => { state.online = true; render(); document.getElementById('refresh')?.click(); });
    setInterval(render, 60000); // ages advance
  }
  const api = {SERVICES, lines, summary, report, setFeeds, render, state};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IgnisHealth = api;
})(typeof window !== 'undefined' ? window : globalThis);
