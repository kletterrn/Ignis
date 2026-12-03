/* Fire picture on the graphics card (WebGL 2): one scenario of a spread-model run drawn per pixel. Used
   by static/forecast.js and compared with the processor-painted picture (paintFront and paint in
   static/spread.js) by tests/webgl.test.cjs. A drawing of model output, never an observation.
   The picture is computed at size × size over run.window (cell coordinates). Arrival time, front speed
   and flame length are read through a cubic B-spline over 4 × 4 cells, so edges are round and stay smooth
   when the map enlarges the picture. This smoothing is for display: it can move a drawn edge by up to
   about half a grid cell. */
(function(root) {
  'use strict';
  const VERTEX = `#version 300 es
in vec2 corner;
out vec2 uv;
void main() { uv = corner * .5 + .5; gl_Position = vec4(corner, 0., 1.); }`;
  const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D field;   // per cell: arrival (min), front speed (m/min), flame length (m), 1 if reached
uniform sampler2D ramp;    // fire-picture colours over time since arrival
uniform ivec2 cells;
uniform vec4 window;       // x0, y0, x1, y1 in cell coordinates
uniform vec4 classes[4];
uniform vec4 burned;
uniform vec4 outline;
uniform float minutes, band, casing, glow, first, span;
uniform int mode;          // 0 operations view, 1 fire picture
in vec2 uv;
out vec4 colour;
vec4 weights(float t) { float a = 1. - t, t2 = t * t, t3 = t2 * t; return vec4(a * a * a, 4. - 6. * t2 + 3. * t3, 1. + 3. * t + 3. * t2 - 3. * t3, t3) / 6.; }
void main() {
  vec2 p = mix(window.xy, window.zw, uv), base = floor(p);
  vec4 wx = weights(p.x - base.x), wy = weights(p.y - base.y);
  vec3 sum = vec3(0.);
  float weight = 0.;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    ivec2 cell = ivec2(base) + ivec2(i - 1, j - 1), inside = clamp(cell, ivec2(0), cells - 1);
    vec4 texel = texelFetch(field, inside, 0);
    float w = wx[i] * wy[j] * texel.a * float(cell == inside);
    sum += w * texel.rgb; weight += w;
  }
  vec3 value = sum / max(weight, 1e-6);
  // Fades out towards land the fire never reaches (water, built-up land, beyond the horizon).
  float since = minutes - value.r, cover = smoothstep(.5, .72, weight);
  if (mode == 1) {
    float u = (since / glow - first) / span;
    vec4 c = texture(ramp, vec2(clamp(u, 0., 1.), .5));
    float alpha = c.a * step(0., u) * cover;
    colour = vec4(c.rgb * alpha, alpha);
    return;
  }
  // Metres behind the front (negative: ahead of it); a front that does not move has no band.
  float metres = mix(sign(since) * 1e6, since * value.g, step(1e-4, value.g));
  float soft = clamp(fwidth(metres), 1e-3, band) * .75;
  float behind = smoothstep(-soft, soft, metres), spent = smoothstep(.65 * band, 1.25 * band, metres);
  vec4 edge = mix(mix(mix(classes[0], classes[1], smoothstep(1.08, 1.32, value.b)), classes[2], smoothstep(2.28, 2.52, value.b)), classes[3], smoothstep(3.28, 3.52, value.b));
  vec4 inner = mix(edge, burned, spent);
  float rim = max(casing, 1.6 * soft);
  float ahead = (1. - behind) * (1. - smoothstep(rim - soft, rim + soft, -metres)) * outline.a, lit = behind * inner.a;
  colour = vec4(inner.rgb * lit + outline.rgb * ahead, lit + ahead) * cover;
}`;
  // A canvas with the compiled program, or null without WebGL 2. `onRestore` runs after a lost context returns.
  function create(size, onRestore) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
    const gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, depth: false, stencil: false});
    if (!gl) return null;
    const picture = {canvas, gl, size, run: null, shown: null, data: null, palette: null, lost: false};
    const build = () => {
      const compile = (type, text) => { const shader = gl.createShader(type); gl.shaderSource(shader, text); gl.compileShader(shader); if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader'); return shader; };
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'program');
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const corner = gl.getAttribLocation(program, 'corner'); gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      const texture = (unit, filter) => { const made = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, made); for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value); return made; };
      texture(0, gl.NEAREST); texture(1, gl.LINEAR);
      const locations = new Map();
      picture.at = name => { if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name)); return locations.get(name); };
      gl.uniform1i(picture.at('field'), 0); gl.uniform1i(picture.at('ramp'), 1);
      gl.viewport(0, 0, size, size); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
      picture.data = null; picture.palette = null;
    };
    try { build(); } catch { return null; }
    canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); picture.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { try { build(); picture.lost = false; onRestore?.(); } catch { /* stays blank; the rings and the panel still show the run */ } });
    return picture;
  }
  /* Draws one run ({grid, arrival, front: {rate, flame, crowned}, window, glow}) at `options.minutes`;
     run null clears. options: {mode: 'ops' | 'picture', minutes, style: {classes, burned, casing} (operations
     view; colours [r, g, b, alpha] with r, g, b 0-255), bandM, casingM, stops (fire-picture colour stops),
     stopsKey (names the stops, so the ramp is uploaded once), colourRamp (spread.colourRamp)}. */
  function draw(picture, run, options) {
    const {gl} = picture;
    if (picture.lost) return;
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!run) return;
    if (picture.data !== run) {
      const {arrival, front, grid} = run, cells = new Float32Array(grid.size * 4);
      for (let k = 0; k < grid.size; k++) if (arrival[k] < Infinity) { cells[k * 4] = arrival[k]; cells[k * 4 + 1] = front.rate[k]; cells[k * 4 + 2] = front.crowned[k] ? 6 : front.flame[k]; cells[k * 4 + 3] = 1; }
      gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, grid.nx, grid.ny, 0, gl.RGBA, gl.FLOAT, cells);
      gl.uniform2i(picture.at('cells'), grid.nx, grid.ny); gl.uniform4fv(picture.at('window'), run.window || [-.5, -.5, grid.nx - .5, grid.ny - .5]);
      picture.data = run;
    }
    const unit = colour => [colour[0] / 255, colour[1] / 255, colour[2] / 255, colour[3]], ops = options.mode === 'ops';
    gl.uniform1i(picture.at('mode'), ops ? 0 : 1); gl.uniform1f(picture.at('minutes'), options.minutes);
    if (ops) {
      const style = options.style, steps = style.classes.length > 1 ? style.classes.slice(1) : Array(4).fill(style.classes[0]);
      gl.uniform4fv(picture.at('classes'), steps.flatMap(unit)); gl.uniform4fv(picture.at('burned'), unit(style.burned)); gl.uniform4fv(picture.at('outline'), style.casing ? unit(style.casing) : [0, 0, 0, 0]);
      gl.uniform1f(picture.at('band'), options.bandM); gl.uniform1f(picture.at('casing'), options.casingM);
    } else {
      if (picture.palette !== options.stopsKey) {
        const {first, span, colours} = options.colourRamp(options.stops);
        gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(colours));
        gl.uniform1f(picture.at('first'), first); gl.uniform1f(picture.at('span'), span);
        picture.palette = options.stopsKey;
      }
      gl.uniform1f(picture.at('glow'), run.glow);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // RGBA pixels of the canvas, top row first (WebGL reads the bottom row first).
  function pixels(picture) {
    const {gl, size} = picture, raw = new Uint8Array(size * size * 4), out = new Uint8ClampedArray(size * size * 4);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    for (let y = 0; y < size; y++) out.set(raw.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    return out;
  }
  root.IgnisFirePicture = {VERTEX, FRAGMENT, create, draw, pixels};
})(typeof window !== 'undefined' ? window : globalThis);
