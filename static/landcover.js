/* Land cover for the spread model from OpenStreetMap vector tiles (OpenMapTiles schema).
   Contains a minimal Mapbox Vector Tile reader; mapped land cover is not a fuel survey. */
(function(root) {
  'use strict';
  const BUILT = new Set(['residential', 'commercial', 'industrial', 'retail', 'garages', 'railway', 'bus_station', 'quarry', 'dam', 'school', 'university', 'college', 'kindergarten', 'hospital', 'stadium']);
  const SHRUB = new Set(['heath', 'scrub', 'shrubbery', 'fell', 'tundra']);
  const PLACES = new Set(['city', 'town', 'suburb', 'village', 'hamlet']);
  const ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
  // Linear features that interrupt fuel but are narrower than a model cell, with an assumed
  // vegetation-free width in metres (paved or ballasted width, open water; verges count as fuel).
  // Assumptions from typical German cross-sections, not mapped widths: OpenStreetMap rarely records them.
  const BARRIER_WIDTH = {motorway: 25, trunk: 15, primary: 10, secondary: 8, tertiary: 6, minor: 5, service: 4, track: 3, rail: 8, river: 15, canal: 15, stream: 3, drain: 2, ditch: 1.5};
  // Cover classes: 0 cannot burn, 1 grassland, 2 arable land, 3 heath / scrub / bog, 5 forest.
  // The second number is the paint order: later classes overwrite earlier ones.
  function classify(layer, properties) {
    if (layer === 'water') return [0, 5];
    if (layer === 'landuse') return BUILT.has(properties.class) ? [0, 4] : null;
    if (layer !== 'landcover') return null;
    switch (properties.class) {
      case 'wood': return [5, 3];
      case 'wetland': return [3, 2];
      case 'sand': case 'rock': case 'ice': return [0, 4];
      case 'farmland': return ['orchard', 'vineyard', 'plant_nursery'].includes(properties.subclass) ? [1, 1] : [2, 1];
      case 'grass': return SHRUB.has(properties.subclass) ? [3, 2] : [1, 1];
      default: return null;
    }
  }
  function reader(bytes) {
    let position = 0;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const api = {
      more: () => position < bytes.length,
      varint() {
        let value = 0, scale = 1, byte;
        do {
          if (position >= bytes.length || scale > 2 ** 63) throw new Error('Corrupt vector tile');
          byte = bytes[position++]; value += (byte & 127) * scale; scale *= 128;
        } while (byte & 128);
        return value;
      },
      chunk() { const length = api.varint(); if (position + length > bytes.length) throw new Error('Corrupt vector tile'); const part = bytes.subarray(position, position + length); position += length; return part; },
      float() { position += 4; return view.getFloat32(position - 4, true); },
      double() { position += 8; return view.getFloat64(position - 8, true); },
      skip(wire) { if (wire === 0) api.varint(); else if (wire === 1) position += 8; else if (wire === 2) api.chunk(); else if (wire === 5) position += 4; else throw new Error('Corrupt vector tile'); }
    };
    return api;
  }
  const text = new TextDecoder();
  const zigzag = value => value % 2 ? -(value + 1) / 2 : value / 2;
  function packed(bytes) { const input = reader(bytes), values = []; while (input.more()) values.push(input.varint()); return values; }
  function decodeValue(bytes) {
    const input = reader(bytes);
    let value = null;
    while (input.more()) {
      const tag = input.varint(), field = tag >> 3;
      if (field === 1) value = text.decode(input.chunk());
      else if (field === 2) value = input.float();
      else if (field === 3) value = input.double();
      else if (field === 4 || field === 5) value = input.varint();
      else if (field === 6) value = zigzag(input.varint());
      else if (field === 7) value = input.varint() !== 0;
      else input.skip(tag & 7);
    }
    return value;
  }
  // Geometry commands → lines of [x, y] in tile units; ClosePath repeats the first point.
  function decodeGeometry(commands) {
    const lines = [];
    let x = 0, y = 0, line = null;
    for (let k = 0; k < commands.length;) {
      const command = commands[k] & 7, count = Math.floor(commands[k] / 8); k++;
      if (command === 7) { if (line && line.length) line.push([...line[0]]); continue; }
      if (command !== 1 && command !== 2) throw new Error('Corrupt vector tile');
      for (let n = 0; n < count; n++) {
        if (k + 1 >= commands.length) throw new Error('Corrupt vector tile');
        x += zigzag(commands[k++]); y += zigzag(commands[k++]);
        if (command === 1) lines.push(line = []);
        line.push([x, y]);
      }
    }
    return lines;
  }
  // Returns {layerName: {extent, features: [{type, properties, lines}]}}; type 1 point, 2 line, 3 polygon.
  function decodeTile(bytes, wanted) {
    const input = reader(bytes), layers = {};
    while (input.more()) {
      const tag = input.varint();
      if (tag >> 3 !== 3 || (tag & 7) !== 2) { input.skip(tag & 7); continue; }
      const layer = reader(input.chunk()), keys = [], values = [], raw = [];
      let name = '', extent = 4096;
      while (layer.more()) {
        const inner = layer.varint(), field = inner >> 3;
        if (field === 1) name = text.decode(layer.chunk());
        else if (field === 2) raw.push(layer.chunk());
        else if (field === 3) keys.push(text.decode(layer.chunk()));
        else if (field === 4) values.push(decodeValue(layer.chunk()));
        else if (field === 5) extent = layer.varint();
        else layer.skip(inner & 7);
      }
      if (wanted && !wanted.includes(name)) continue;
      const features = raw.map(chunk => {
        const feature = reader(chunk), properties = {};
        let type = 0, lines = [];
        while (feature.more()) {
          const inner = feature.varint(), field = inner >> 3;
          if (field === 2) { const tags = packed(feature.chunk()); for (let k = 0; k + 1 < tags.length; k += 2) properties[keys[tags[k]]] = values[tags[k + 1]]; }
          else if (field === 3) type = feature.varint();
          else if (field === 4) lines = decodeGeometry(packed(feature.chunk()));
          else feature.skip(inner & 7);
        }
        return {type, properties, lines};
      });
      layers[name] = {extent, features};
    }
    return layers;
  }
  const tileXY = (lon, lat, zoom) => { const k = 2 ** zoom, r = lat * Math.PI / 180; return [(lon + 180) / 360 * k, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * k]; };
  const lonLat = (x, y, zoom) => { const k = 2 ** zoom; return [x / k * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / k))) * 180 / Math.PI]; };
  // Highest zoom whose tiles covering [west, south, east, north] stay within `limit` requests.
  function tileRange(bounds, limit = 20, maxZoom = 14) {
    for (let zoom = maxZoom; ; zoom--) {
      const [x0, y0] = tileXY(bounds[0], bounds[3], zoom), [x1, y1] = tileXY(bounds[2], bounds[1], zoom);
      const range = {zoom, x0: Math.floor(x0), y0: Math.floor(y0), x1: Math.floor(x1), y1: Math.floor(y1)};
      if ((range.x1 - range.x0 + 1) * (range.y1 - range.y0 + 1) <= limit || zoom === 0) return range;
    }
  }
  // One decoded tile → land-cover areas (closed rings in lon/lat, with class and paint order), named places
  // and main traffic routes.
  function tileCover(bytes, zoom, x, y) {
    const layers = decodeTile(bytes, ['landcover', 'landuse', 'water', 'waterway', 'place', 'transportation', 'transportation_name']), areas = [], places = [], routes = [], barriers = [];
    for (const [name, layer] of Object.entries(layers)) {
      const convert = point => lonLat(x + point[0] / layer.extent, y + point[1] / layer.extent, zoom);
      for (const feature of layer.features) {
        if (name === 'place') {
          const point = feature.lines[0]?.[0], label = feature.properties['name:de'] || feature.properties.name;
          if (feature.type === 1 && point && label && PLACES.has(feature.properties.class) && point[0] >= 0 && point[1] >= 0 && point[0] < layer.extent && point[1] < layer.extent) {
            const [lon, lat] = convert(point); places.push({name: String(label).slice(0, 80), kind: feature.properties.class, lon, lat});
          }
          continue;
        }
        if ((name === 'transportation' || name === 'waterway') && feature.type === 2 && feature.properties.brunnel !== 'tunnel') {
          // Roads, tracks, railways and watercourses as barriers; tunnels and culverts do not interrupt fuel.
          const kind = feature.properties.class, rail = kind === 'rail' && (!feature.properties.subclass || feature.properties.subclass === 'rail');
          const widthM = kind === 'rail' ? (rail ? BARRIER_WIDTH.rail : 0) : BARRIER_WIDTH[kind] || 0, lines = feature.lines.filter(line => line.length >= 2);
          if (widthM && lines.length) barriers.push({kind, widthM, lines: lines.map(line => line.map(convert))});
          if (name === 'waterway') continue;
        }
        if (name === 'transportation' || name === 'transportation_name') {
          // Numbered or named main roads (from the label layer) and railways, as lines in lon/lat.
          const kind = feature.properties.class, lines = feature.type === 2 ? feature.lines.filter(line => line.length >= 2).map(line => line.map(convert)) : [];
          const label = name === 'transportation_name' && ROADS.has(kind) ? feature.properties.ref || (kind === 'tertiary' ? null : feature.properties['name:de'] || feature.properties.name) : null;
          if (lines.length && label) routes.push({name: String(label).replace(/\s+/g, ' ').slice(0, 40), kind: 'road', lines});
          else if (lines.length && name === 'transportation' && kind === 'rail' && !feature.properties.brunnel) routes.push({name: 'Bahnstrecke', kind: 'rail', lines});
          continue;
        }
        const kind = feature.type === 3 ? classify(name, feature.properties) : null;
        if (kind) areas.push({cover: kind[0], rank: kind[1], lines: feature.lines.filter(line => line.length >= 4).map(line => line.map(convert))});
      }
    }
    return {areas, places, routes, barriers};
  }
  // Date of an OpenFreeMap tile set from its address (planet/20261122_124456_pt/...), or null.
  function tileSetDate(url) {
    const match = /\/(\d{4})(\d{2})(\d{2})_\d{6}/.exec(String(url || ''));
    return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
  }
  const api = {BARRIER_WIDTH, tileSetDate, classify, decodeTile, tileXY, lonLat, tileRange, tileCover};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IgnisLandCover = api;
})(typeof window !== 'undefined' ? window : globalThis);
