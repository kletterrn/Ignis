{
  const $ = id => document.getElementById(id);
  const RAD = Math.PI / 180;
  const LAYERS = [
    {key: 'real', name: 'Realer Brand', sub: 'Infrarot-Kartierung, CAL FIRE', colour: '#ffffff'},
    {key: 'farsite', name: 'FARSITE', sub: 'Modell des US Forest Service', colour: '#4cc3ff'},
    {key: 'ignis_base', name: 'Ignis, Basisszenario', sub: 'Ignis-Modell', colour: '#ffe65c'},
    {key: 'ignis_worst', name: 'Ignis, ungünstiges Szenario', sub: 'Ignis-Modell', colour: '#f0a030'},
    {key: 'claude', name: 'Claude, erster Blindlauf', sub: 'KI-Vorhersage vom 3.12.2026, ohne Karte; kennt den Brand evtl. aus dem Training', colour: '#c79bff'},
    {key: 'claude2', name: 'Claude, verfeinert', sub: 'nach Kenntnis des Ausgangs überarbeitet (4.12.2026) – kein Blindlauf', colour: '#ff7ab8'}];
  const COVER = {5: '#24412f', 4: '#2b4a34', 3: '#4a4630', 1: '#33463a', 2: '#474832', 6: '#2a4544'};
  const ROAD = {motorway: ['#d6dbd0', 2.6], trunk: ['#d6dbd0', 2.2], primary: ['#c9cfc4', 1.8], secondary: ['#aeb5aa', 1.4], tertiary: ['#9aa298', 1.1], minor: ['#6f786f', .6], river: ['#3d7fa6', 1.6], stream: ['#3d7fa6', .7]};
  const CHRON = [[0, 'Erster Notruf, Rauch oberhalb Skull Rock'], [16, 'Erste Lagemeldung: 10 Acres, Wind 40 mph Richtung Meer'], [20, 'Etwa 30 Acres'], [53, 'Etwa 200 Acres'], [90, 'Feuer springt über den Palisades Drive'], [221, 'Infrarot-Umriss: 770 Acres (312 ha)'], [287, 'Infrarot-Umriss: 1.308 Acres (529 ha)'], [467, 'Infrarot-Umriss: 2.920 Acres (1.182 ha)'], [525, 'Alle Luftfahrzeuge am Boden, Sturmböen'], [570, 'Schätzung: über 3.000 Acres']];
  const state = {t: 467, wx: 'station', on: {real: true, farsite: true, ignis_base: true, ignis_worst: true, claude: true, claude2: true}, playing: false};
  const view = {cx: -2500, cy: -500, mpp: 14};
  let data, base, hill, claude = {}, refined = {}, W = 0, H = 0, dpr = 1, kx, ky;
  const canvas = $('map'), ctx = canvas.getContext('2d');
  const sx = x => W / 2 + (x - view.cx) / view.mpp, sy = y => H / 2 - (y - view.cy) / view.mpp;
  const clock = m => { const t = 10 * 60 + 30 + Math.round(m); return `${Math.floor(t / 60) % 24}:${String(t % 60).padStart(2, '0')}`; };
  const fmt = new Intl.NumberFormat('de-DE', {maximumFractionDigits: 0});
  const escape = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  // model fills: one canvas per model, cell = 30 m on the display grid
  const fills = {};
  function paintModels() {
    const g = data.grid;
    for (const key of ['farsite', 'ignis_base', 'ignis_worst']) {
      const name = key === 'farsite' ? `farsite_${state.wx}` : `${key}_${state.wx}`, m = data.models[name];
      let f = fills[key];
      if (!f) { const c = document.createElement('canvas'); c.width = g.nx; c.height = g.ny; f = fills[key] = {c, g: c.getContext('2d')}; f.img = f.g.createImageData(g.nx, g.ny); }
      const px = f.img.data; px.fill(0);
      const hex = LAYERS.find(l => l.key === key).colour, r = parseInt(hex.slice(1, 3), 16), gg = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
      const alpha = key === 'ignis_worst' ? 70 : 150;
      for (let k = 0; k < m.i.length; k++) if (m.m[k] <= state.t) { const o = m.i[k] * 4; px[o] = r; px[o + 1] = gg; px[o + 2] = b; px[o + 3] = alpha; }
      f.g.putImageData(f.img, 0, 0);
    }
  }
  function path(rings) { ctx.beginPath(); for (const ring of rings) for (let k = 0; k < ring.length; k += 2) { const X = sx(ring[k]), Y = sy(ring[k + 1]); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } }
  function draw() {
    if (!data) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#16262a'; ctx.fillRect(0, 0, W, H);
    // basemap
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const [cover, rank, rings] of base.areas) { ctx.fillStyle = cover === 0 ? (rank === 5 ? '#1d4560' : '#3c403e') : COVER[cover] || '#2f4136'; path(rings); ctx.fill('evenodd'); }
    const g = data.grid, gx0 = g.x0, gy1 = g.y1, gw = (g.x1 - g.x0) / view.mpp, gh = (g.y1 - g.y0) / view.mpp;
    ctx.drawImage(hill, sx(gx0), sy(gy1), gw, gh);
    for (const [kind, lines] of base.roads) { const s = ROAD[kind]; if (!s || (kind === 'minor' && view.mpp > 10)) continue; ctx.strokeStyle = s[0]; ctx.lineWidth = s[1]; path(lines); ctx.stroke(); }
    // models (unfavourable first, it is the widest)
    ctx.imageSmoothingEnabled = false;
    for (const key of ['ignis_worst', 'farsite', 'ignis_base']) if (state.on[key] && fills[key]) ctx.drawImage(fills[key].c, sx(gx0), sy(gy1), gw, gh);
    ctx.imageSmoothingEnabled = true;
    // Claude: polygon of the latest predicted hour not after t
    const cl = claude[state.wx];
    if (state.on.claude && cl) {
      const p = cl.perimeters.filter(q => q.hours * 60 <= state.t + .5).pop();
      if (p) { ctx.strokeStyle = '#c79bff'; ctx.lineWidth = 3; ctx.setLineDash([10, 6]); path([p.polygon.flatMap(([lo, la]) => [(lo - g.lon) * kx, (la - g.lat) * ky])]); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]); }
    }
    // Claude, refined after the outcome was known: every 300 m cell whose arrival time is not after t
    const re = refined[state.wx];
    if (state.on.claude2 && re) {
      const q = re.grid, n = q.cols, burnt = new Uint8Array(q.rows * n), size = q.cell / view.mpp;
      for (const [r, c, h] of re.cells) if (h * 60 <= state.t + .5) burnt[r * n + c] = 1;
      const X = c => sx(q.x0 + c * q.cell), Y = r => sy(q.y1 - r * q.cell);
      ctx.fillStyle = 'rgba(255,122,184,.22)'; ctx.beginPath();
      for (let r = 0; r < q.rows; r++) for (let c = 0; c < n; c++) if (burnt[r * n + c]) ctx.rect(X(c), Y(r), size, size);
      ctx.fill();
      ctx.strokeStyle = '#ff7ab8'; ctx.lineWidth = 3; ctx.beginPath();
      for (let r = 0; r < q.rows; r++) for (let c = 0; c < n; c++) {
        if (!burnt[r * n + c]) continue;
        if (!r || !burnt[(r - 1) * n + c]) { ctx.moveTo(X(c), Y(r)); ctx.lineTo(X(c + 1), Y(r)); }
        if (r === q.rows - 1 || !burnt[(r + 1) * n + c]) { ctx.moveTo(X(c), Y(r + 1)); ctx.lineTo(X(c + 1), Y(r + 1)); }
        if (!c || !burnt[r * n + c - 1]) { ctx.moveTo(X(c), Y(r)); ctx.lineTo(X(c), Y(r + 1)); }
        if (c === n - 1 || !burnt[r * n + c + 1]) { ctx.moveTo(X(c + 1), Y(r)); ctx.lineTo(X(c + 1), Y(r + 1)); }
      }
      ctx.stroke();
    }
    // real perimeter: the latest infrared map not after t; dashed once it is more than half an hour old
    const obs = data.observed.filter(o => o.minutes <= state.t).pop();
    const stale = obs && state.t - obs.minutes > 30;
    if (state.on.real && obs) {
      for (const poly of obs.rings) { path(poly); ctx.strokeStyle = 'rgba(10,15,15,.85)'; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.setLineDash(stale ? [3, 7] : []); ctx.stroke(); ctx.setLineDash([]); }
    }
    $('obsnote').hidden = !(state.on.real && obs);
    $('obsnote').classList.toggle('stale', Boolean(stale));
    if (obs) {
      const last = obs === data.observed[data.observed.length - 1];
      $('obsnote').textContent = `Weiße Linie: realer Brand laut Infrarot um ${clock(obs.minutes)} Uhr, ${fmt.format(obs.acres)} Acres (${fmt.format(obs.acres * .404686)} ha)`
        + (stale ? (last ? '. Danach bis zum nächsten Mittag nicht kartiert: Der reale Brand war um ' + clock(state.t) + ' Uhr größer als diese Linie.' : '. Stand von ' + clock(obs.minutes) + ' Uhr, der Brand ist seither gewachsen.') : '');
    }
    // places
    ctx.font = '600 15px "DM Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [name, kind, x, y] of base.places) {
      if (kind === 'hamlet' && view.mpp > 9) continue;
      const X = sx(x), Y = sy(y); if (X < -80 || X > W + 80 || Y < -20 || Y > H + 20) continue;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,36,31,.9)'; ctx.strokeText(name, X, Y); ctx.fillStyle = '#eef1ea'; ctx.fillText(name, X, Y);
    }
    // ignition
    ctx.beginPath(); ctx.arc(sx(0), sy(0), 8, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#14241f'; ctx.stroke();
    ctx.beginPath(); ctx.arc(sx(0), sy(0), 3, 0, 2 * Math.PI); ctx.fillStyle = '#e23428'; ctx.fill();
    // scale bar
    const m = view.mpp * 120 > 3000 ? 5000 : view.mpp * 120 > 1200 ? 2000 : 1000, len = m / view.mpp, x = W > 900 ? 24 : 16, y = H - 30;
    ctx.fillStyle = 'rgba(20,36,31,.9)'; ctx.fillRect(x - 8, y - 22, len + 16, 34); ctx.fillStyle = '#eef1ea'; ctx.fillRect(x, y, len, 4);
    ctx.font = '600 14px "DM Sans", system-ui, sans-serif'; ctx.fillText(m / 1000 + ' km', x + len / 2, y - 9);
  }
  function update() {
    $('clock').textContent = clock(state.t) + ' Uhr';
    $('since').textContent = state.t ? `${Math.floor(state.t / 60)} Std. ${Math.round(state.t % 60)} Min. nach Brandbeginn` : 'Brandbeginn, erster Notruf';
    $('chron').innerHTML = CHRON.map(([m, text]) => `<li class="${m <= state.t ? '' : 'future'}"><b>${clock(m)}</b><span>${escape(text)}</span></li>`).join('');
    paintModels(); draw();
  }
  function score() {
    const c = data.compare, cols = [['farsite', 'FARSITE'], ['ignis_base', 'Ignis Basis'], ['ignis_worst', 'Ignis ungünstig']];
    if (claude[state.wx]?.score) cols.push(['claude', 'Claude blind']);
    if (refined[state.wx]?.score) cols.push(['claude2', 'Claude verfeinert*']);
    const head = `<tr><th>Uhrzeit</th><th>Real</th>${cols.map(([, n]) => `<th>${n}</th>`).join('')}</tr>`;
    const rows = Object.keys(c.observed).sort((a, b) => a - b).map(m => {
      const cell = key => { const r = key === 'claude' ? claude[state.wx].score[m] : key === 'claude2' ? refined[state.wx].score[m] : c.models[key === 'farsite' ? `farsite_${state.wx}` : `${key}_${state.wx}`][m]; return r ? `<td>${fmt.format(r.model_ha)}<small>${Math.round(r.covered_share * 100)} %</small></td>` : '<td>–</td>'; };
      return `<tr><td>${clock(Number(m))}</td><td>${fmt.format(c.observed[m].ha)}</td>${cols.map(([k]) => cell(k)).join('')}</tr>`;
    }).join('');
    $('score').innerHTML = head + rows;
    const re = refined[state.wx];
    $('refnote').hidden = !re;
    if (re) $('refnote').textContent = '* Nach Kenntnis des Ausgangs überarbeitet, kein Blindlauf.' + (re.repeat ? ' Derselbe Lauf wiederholt: ' + Object.keys(re.repeat).sort((a, b) => a - b).map(m => `${clock(Number(m))} Uhr ${fmt.format(re.repeat[m].model_ha)} ha`).join(', ') + '.' : '');
  }
  function layers() {
    $('layers').innerHTML = LAYERS.map(l => {
      const missing = (l.key === 'claude' && !claude[state.wx]) || (l.key === 'claude2' && !refined[state.wx]);
      return `<button class="layer" data-k="${l.key}" aria-pressed="${state.on[l.key] && !missing}" ${missing ? 'disabled' : ''}><span class="sw" style="background:${l.key === 'real' ? 'transparent;border:3px solid #1d2a23' : l.colour}"></span><span><b>${escape(l.name)}</b><span>${escape(missing ? 'noch nicht gerechnet' : l.sub)}</span></span></button>`;
    }).join('');
  }
  $('layers').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; state.on[b.dataset.k] = !state.on[b.dataset.k]; layers(); draw(); };
  $('wx').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.wx = b.dataset.w; for (const x of $('wx').children) x.setAttribute('aria-pressed', String(x === b)); layers(); score(); update(); };
  $('t').oninput = () => { setPlaying(false); state.t = Number($('t').value); update(); };
  let last = 0;
  function tick(now) { if (!state.playing) return; const dt = last ? (now - last) / 1000 : 0; last = now; state.t = Math.min(720, state.t + dt * 720 / 20); $('t').value = state.t; update(); if (state.t >= 720) return setPlaying(false); requestAnimationFrame(tick); }
  function setPlaying(on) { state.playing = on; $('play').textContent = on ? '❚❚' : '▶'; $('play').setAttribute('aria-label', on ? 'Anhalten' : 'Abspielen'); if (on) { if (state.t >= 720) state.t = 0; last = 0; requestAnimationFrame(tick); } }
  $('play').onclick = () => setPlaying(!state.playing);
  document.addEventListener('keydown', e => { if (e.key === ' ' && !(e.target.closest && e.target.closest('input,button'))) { e.preventDefault(); setPlaying(!state.playing); } });
  // pan and zoom
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = {x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy}; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!down) return; view.cx = down.cx - (e.clientX - down.x) * view.mpp; view.cy = down.cy + (e.clientY - down.y) * view.mpp; draw(); });
  canvas.addEventListener('pointerup', () => { down = null; });
  function zoomBy(f, px = W / 2, py = H / 2) { const bx = view.cx + (px - W / 2) * view.mpp, by = view.cy - (py - H / 2) * view.mpp; view.mpp = Math.max(4, Math.min(40, view.mpp * f)); view.cx = bx - (px - W / 2) * view.mpp; view.cy = by + (py - H / 2) * view.mpp; draw(); }
  canvas.addEventListener('wheel', e => { e.preventDefault(); const r = canvas.getBoundingClientRect(); zoomBy(Math.exp(e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, {passive: false});
  $('zin').onclick = () => zoomBy(1 / 1.4); $('zout').onclick = () => zoomBy(1.4);
  const resize = new ResizeObserver(() => { const r = $('mapwrap').getBoundingClientRect(); dpr = window.devicePixelRatio || 1; W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); draw(); });
  const image = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
  Promise.all([fetch('data.json').then(r => r.json()), fetch('basemap.json').then(r => r.json()), image('hillshade.png'),
    ...['station', 'hrrr'].map(w => fetch(`claude_${w}.json`).then(r => r.ok ? r.json() : null).catch(() => null)),
    ...['station', 'hrrr'].map(w => fetch(`claude_refined_${w}.json`).then(r => r.ok ? r.json() : null).catch(() => null))])
    .then(([d, b, h, cs, ch, rs, rh]) => {
      data = d; base = b; hill = h; if (cs) claude.station = cs; if (ch) claude.hrrr = ch; if (rs) refined.station = rs; if (rh) refined.hrrr = rh;
      kx = 6371008.8 * Math.cos(d.grid.lat * RAD) * RAD; ky = 6371008.8 * RAD;
      view.mpp = Math.max(8, Math.min(24, 15000 / Math.max(400, $('mapwrap').clientWidth)));
      $('loading').remove(); layers(); score(); resize.observe($('mapwrap')); update();
    }).catch(err => { $('loading').textContent = 'Laden fehlgeschlagen: ' + err.message; });
}
