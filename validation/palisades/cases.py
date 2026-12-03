"""Cases for the Claude forecast: Palisades and the test fires. Fetches open data once, then builds the
prompt inputs from the committed files only.

    python cases.py fetch <case>        download fuels, terrain, weather and mapped perimeters (network)
    python cases.py build [<case>]      write cases/<case>/inputs_<method>_<weather>.json (no network)
    python cases.py show <case>         print the coarse fuel and terrain grid

Needs numpy. The case list, the window rule and the moisture rule are in cases.json and PROTOCOL.md;
they were committed before the first Claude run on the test fires.

Sources: LANDFIRE fuel models (Scott and Burgan 40) and elevation, USGS/USFS, lfps.usgs.gov ImageServer;
HRRR analysis through the Open-Meteo historical forecast API; heat perimeters of 2026 from the public
CAL FIRE / Cal OES FIRIS service (CA_Perimeters_NIFC_FIRIS_public_view); discovery time and point of
origin from the NIFC WFIGS incident locations. No key, no account.
"""
import datetime as dt
import json
import math
import pathlib
import sys
import urllib.parse
import urllib.request

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
CASES = json.loads((HERE / 'cases.json').read_text(encoding='utf-8'))
R = 6371008.8
AGENT = {'User-Agent': 'ignis-validation'}
LANDFIRE = 'https://lfps.usgs.gov/arcgis/rest/services/{}/ImageServer/exportImage'
OPEN_METEO = 'https://historical-forecast-api.open-meteo.com/v1/forecast'
FIRIS = 'https://services1.arcgis.com/jUJYIo9tSA7EHvfZ/arcgis/rest/services/CA_Perimeters_NIFC_FIRIS_public_view/FeatureServer/0/query'
WFIGS = 'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations/FeatureServer/0/query'

# Scott and Burgan (2005) fuel models as coded by LANDFIRE: name, fuel bed depth in feet (None: no fuel model)
FUELS = {
    91: ('NB1', 'urban or developed', None), 92: ('NB2', 'snow or ice', None), 93: ('NB3', 'agriculture', None),
    98: ('NB8', 'open water', None), 99: ('NB9', 'bare ground', None),
    101: ('GR1', 'short, sparse dry climate grass', .4), 102: ('GR2', 'low load dry climate grass', 1.0),
    103: ('GR3', 'low load, very coarse humid climate grass', 2.0), 104: ('GR4', 'moderate load dry climate grass', 2.0),
    105: ('GR5', 'low load humid climate grass', 1.5), 106: ('GR6', 'moderate load humid climate grass', 1.5),
    107: ('GR7', 'high load dry climate grass', 3.0), 108: ('GR8', 'high load, very coarse humid climate grass', 4.0),
    109: ('GR9', 'very high load humid climate grass', 5.0),
    121: ('GS1', 'low load dry climate grass-shrub', .9), 122: ('GS2', 'moderate load dry climate grass-shrub', 1.5),
    123: ('GS3', 'moderate load humid climate grass-shrub', 1.8), 124: ('GS4', 'high load humid climate grass-shrub', 2.1),
    141: ('SH1', 'low load dry climate shrub', 1.0), 142: ('SH2', 'moderate load dry climate shrub', 1.0),
    143: ('SH3', 'moderate load humid climate shrub', 2.4), 144: ('SH4', 'low load humid climate timber-shrub', 3.0),
    145: ('SH5', 'high load dry climate shrub (chaparral)', 6.0), 146: ('SH6', 'low load humid climate shrub', 2.0),
    147: ('SH7', 'very high load dry climate shrub', 6.0), 148: ('SH8', 'high load humid climate shrub', 3.0),
    149: ('SH9', 'very high load humid climate shrub', 4.4),
    161: ('TU1', 'low load dry climate timber-grass-shrub', .6), 162: ('TU2', 'moderate load humid climate timber-shrub', 1.0),
    163: ('TU3', 'moderate load humid climate timber-grass-shrub', 1.3), 164: ('TU4', 'dwarf conifer with understory', .5),
    165: ('TU5', 'very high load dry climate timber-shrub', 1.0),
    181: ('TL1', 'low load compact conifer litter', .2), 182: ('TL2', 'low load broadleaf litter', .2),
    183: ('TL3', 'moderate load conifer litter', .3), 184: ('TL4', 'small downed logs', .4),
    185: ('TL5', 'high load conifer litter', .6), 186: ('TL6', 'moderate load broadleaf litter', .3),
    187: ('TL7', 'large downed logs', .4), 188: ('TL8', 'long-needle litter', .3), 189: ('TL9', 'very high load broadleaf litter', .6),
    201: ('SB1', 'low load activity fuel', 1.0), 202: ('SB2', 'moderate load activity fuel or low load blowdown', 1.0),
    203: ('SB3', 'high load activity fuel or moderate load blowdown', 1.2), 204: ('SB4', 'high load blowdown', 2.7)}
NB_SYMBOL = {91: '#', 92: '*', 93: '=', 98: '~', 99: '.'}
WATER = 98
COARSE = 300          # cell of the prompt grid, metres
WINDOW = 18000        # side of the prompt grid, metres
UPWIND_SHARE = .25    # the ignition sits a quarter of the window from the upwind edge
FINE = 30          # fuel raster, metres
ELEV = 60          # stored elevation raster, metres (mean of 2 x 2 LANDFIRE cells)


def scale(lat):
    return R * math.cos(math.radians(lat)) * math.pi / 180, R * math.pi / 180


def get(url, params=None, binary=False):
    if params:
        url += '?' + urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=180) as response:
        data = response.read()
    return data if binary else json.loads(data)


def case_dir(name):
    path = HERE / 'cases' / name
    path.mkdir(parents=True, exist_ok=True)
    return path


def start_utc(case):
    return dt.datetime.fromisoformat(case['start_utc'])


def start_local(case):
    zone = dt.timezone(dt.timedelta(hours=case['utc_offset_hours']))
    return start_utc(case).astimezone(zone).strftime('%Y-%m-%d %H:%M ') + case['zone_name']


def weather_source(case, weather):
    entry = case['weather'][weather]
    if 'hourly_from' in entry:
        return json.loads((HERE / entry['hourly_from']).read_text(encoding='utf-8'))['weather_source']
    return entry['source']


# ---- window: 18 km square of 300 m cells, shifted downwind, the ignition in the centre of a cell ----

def mean_wind_from(hourly):
    """Vector mean of the hourly wind (direction it comes from) over the forecast hours."""
    u = sum(h['wind_10m_kmh'] * math.sin(math.radians(h['wind_from_deg'])) for h in hourly)
    v = sum(h['wind_10m_kmh'] * math.cos(math.radians(h['wind_from_deg'])) for h in hourly)
    return math.degrees(math.atan2(u, v)) % 360


def window(case, wind_from):
    """Window edges in metres east and north of the ignition. The window centre lies downwind of the
    ignition so that the ignition is a quarter of the window from the upwind edge on the wind axis; edges are
    snapped to the coarse cell with the ignition in the middle of a cell. Palisades: moved by up to 15 m onto
    the 30 m lattice of the demo's display grid, so that both grids share their cells."""
    to = math.radians((wind_from + 180) % 360)
    shift = WINDOW * (.5 - UPWIND_SHARE)
    cx, cy = shift * math.sin(to), shift * math.cos(to)
    snap = lambda v: (math.floor((v - WINDOW / 2) / COARSE + .5) - .5) * COARSE
    x0, y0 = snap(cx), snap(cy)
    if 'also_cover' in case:
        x0 = case['also_cover']['x0'] + round((x0 - case['also_cover']['x0']) / FINE) * FINE
        y0 = case['also_cover']['y1'] + round((y0 - case['also_cover']['y1']) / FINE) * FINE      # that grid is anchored at its top edge
    return {'x0': x0, 'x1': x0 + WINDOW, 'y0': y0, 'y1': y0 + WINDOW}


def landscape_extent(case, win):
    """Grid that holds the window (and, for Palisades, the demo's display grid), on the 60 m lattice of the window."""
    e = dict(win)
    for key, sign in (('x0', -1), ('y0', -1), ('x1', 1), ('y1', 1)):
        if 'also_cover' in case:
            beyond = max(0, sign * (case['also_cover'][key] - win[key]))
            e[key] = win[key] + sign * math.ceil(beyond / ELEV) * ELEV
    return e


# ---- fetch ----

def fetch_weather(case, name):
    lon, lat = case['ignition']['lon'], case['ignition']['lat']
    t0 = start_utc(case)
    data = get(OPEN_METEO, {'latitude': lat, 'longitude': lon, 'start_date': (t0 - dt.timedelta(days=1)).date().isoformat(),
                            'end_date': (t0 + dt.timedelta(days=1)).date().isoformat(), 'models': 'ncep_hrrr_conus',
                            'hourly': 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m'})
    data['source'] = 'HRRR analysis (NOAA) through the Open-Meteo historical forecast API, grid point nearest the ignition'
    (case_dir(name) / 'weather_hrrr.json').write_text(json.dumps(data), encoding='utf-8')


def hourly_weather(case, name, weather):
    """Hourly rows from one hour before the start to twelve hours after it, as in the first blind inputs."""
    if 'hourly_from' in case.get('weather', {}).get(weather, {}):          # Palisades: the rows of the blind inputs
        return json.loads((HERE / case['weather'][weather]['hourly_from']).read_text(encoding='utf-8'))['hourly_weather']
    wx = json.loads((case_dir(name) / f'weather_{weather}.json').read_text(encoding='utf-8'))['hourly']
    t0 = start_utc(case); zone = dt.timezone(dt.timedelta(hours=case['utc_offset_hours'])); rows = []
    for k, stamp in enumerate(wx['time']):
        t = dt.datetime.fromisoformat(stamp).replace(tzinfo=dt.timezone.utc)
        if t0 - dt.timedelta(hours=1) <= t <= t0 + dt.timedelta(hours=12):
            rows.append({'time_local': t.astimezone(zone).strftime('%Y-%m-%d %H:%M ') + case['zone_name'],
                         'wind_10m_kmh': wx['wind_speed_10m'][k], 'gust_10m_kmh': wx['wind_gusts_10m'][k],
                         'wind_from_deg': wx['wind_direction_10m'][k], 'temp_c': wx['temperature_2m'][k], 'rh_pct': wx['relative_humidity_2m'][k]})
    return rows


def albers(lon, lat):
    """EPSG:5070 (NAD83 / Conus Albers), forward, after Snyder (1987); the projection of the LANDFIRE rasters."""
    a, f = 6378137.0, 1 / 298.257222101
    e2 = f * (2 - f); e = math.sqrt(e2)
    q = lambda p: (1 - e2) * (np.sin(p) / (1 - e2 * np.sin(p) ** 2) - np.log((1 - e * np.sin(p)) / (1 + e * np.sin(p))) / (2 * e))
    m = lambda p: np.cos(p) / np.sqrt(1 - e2 * np.sin(p) ** 2)
    p1, p2, p0, l0 = (math.radians(v) for v in (29.5, 45.5, 23.0, -96.0))
    n = (m(p1) ** 2 - m(p2) ** 2) / (q(p2) - q(p1)); c = m(p1) ** 2 + n * q(p1)
    rho0 = a * math.sqrt(c - n * q(p0)) / n
    rho = a * np.sqrt(c - n * q(np.radians(lat))) / n; theta = n * (np.radians(lon) - l0)
    return rho * np.sin(theta), rho0 - rho * np.cos(theta)


def fetch_raster(service, lon, lat, extent):
    """A LANDFIRE layer on the local 30 m grid: the native 30 m cells are fetched unresampled and the nearest one is taken."""
    kx, ky = scale(lat)
    nx, ny = round((extent['x1'] - extent['x0']) / FINE), round((extent['y1'] - extent['y0']) / FINE)
    xs = extent['x0'] + (np.arange(nx) + .5) * FINE; ys = extent['y1'] - (np.arange(ny) + .5) * FINE
    X, Y = np.meshgrid(xs, ys)
    ax, ay = albers(lon + X / kx, lat + Y / ky)
    snap = lambda v, up: (math.ceil((v - 15) / 30) if up else math.floor((v - 15) / 30)) * 30 + 15      # LANDFIRE cell edges
    xmin, xmax, ymin, ymax = snap(ax.min() - 60, False), snap(ax.max() + 60, True), snap(ay.min() - 60, False), snap(ay.max() + 60, True)
    width, height = round((xmax - xmin) / 30), round((ymax - ymin) / 30)
    native = np.empty((height, width), np.int16)
    for top in range(0, height, 500):                  # in strips, to stay well inside the service limits
        rows = min(500, height - top)
        box = f'{xmin},{ymax - (top + rows) * 30},{xmax},{ymax - top * 30}'
        raw = get(LANDFIRE.format(service), {'bbox': box, 'bboxSR': 5070, 'imageSR': 5070, 'size': f'{width},{rows}', 'format': 'bsq',
                                             'pixelType': 'S16', 'interpolation': 'RSP_NearestNeighbor', 'f': 'image'}, binary=True)
        native[top:top + rows] = np.frombuffer(raw[:width * rows * 2], dtype='<i2').reshape(rows, width)
    return native[((ymax - ay) // 30).astype(int), ((ax - xmin) // 30).astype(int)]


def fetch_perimeters(case, name):
    q = case['perimeters']
    data = get(FIRIS, {'where': f"upper(incident_name)='{q['incident_name']}'", 'outFields': 'source,poly_DateCurrent,mission,area_acres,description',
                       'outSR': 4326, 'geometryPrecision': 6, 'orderByFields': 'poly_DateCurrent', 'f': 'geojson'})
    t0 = start_utc(case); maps = []
    for f in data['features']:
        p = f['properties']; t = dt.datetime.fromtimestamp(p['poly_DateCurrent'] / 1000, dt.timezone.utc)
        hours = (t - t0).total_seconds() / 3600
        if not 0 < hours <= q['within_hours']:
            continue
        g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        maps.append({'time_utc': t.strftime('%Y-%m-%dT%H:%M:%SZ'), 'minutes': round(hours * 60), 'acres': round(p['area_acres']),
                     'source': p['source'], 'mission': p['mission'], 'polygons': polys})
    # a map that is over a fifth larger than a later one contradicts it and is left out (PROTOCOL.md)
    maps = [m for k, m in enumerate(maps) if not any(m['acres'] > 1.2 * later['acres'] for later in maps[k + 1:])]
    out = {'source': 'CAL FIRE / Cal OES FIRIS public heat perimeters (CA_Perimeters_NIFC_FIRIS_public_view), fetched '
                     + dt.date.today().isoformat(), 'incident_name': q['incident_name'], 'maps': maps}
    (case_dir(name) / 'observed.json').write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
    print(name, 'perimeters:', [(m['minutes'], m['acres'], m['source']) for m in maps])


def fetch(name):
    case = CASES['cases'][name]
    if 'perimeters' in case:
        fetch_perimeters(case, name)
    if 'hrrr' in case['weather'] and 'hourly_from' not in case['weather']['hrrr']:
        fetch_weather(case, name)
    weather = next(iter(case['weather']))
    win = window(case, mean_wind_from(hourly_weather(case, name, weather)[1:]))
    ext = landscape_extent(case, win)
    lon, lat = case['ignition']['lon'], case['ignition']['lat']
    fuel = fetch_raster(case['landfire']['fuel'], lon, lat, ext)
    elev = fetch_raster(case['landfire']['elevation'], lon, lat, ext)
    codes = sorted(int(c) for c in np.unique(fuel))
    index = np.searchsorted(codes, fuel).astype(np.uint8)
    ny, nx = elev.shape; k = ELEV // FINE
    elev = np.clip(elev, 0, None).reshape(ny // k, k, nx // k, k).mean(axis=(1, 3)).round().astype(np.int16)
    np.savez_compressed(case_dir(name) / 'landscape.npz', fuel=index, codes=np.array(codes, np.int16), elev=elev,
                        extent=np.array([ext['x0'], ext['x1'], ext['y0'], ext['y1']], float))
    print(name, 'landscape', fuel.shape, 'codes', codes, 'window', win)


# ---- build ----

def landscape(name):
    z = np.load(case_dir(name) / 'landscape.npz')
    x0, x1, y0, y1 = (float(v) for v in z['extent'])
    return {'fuel': z['codes'][z['fuel']].astype(int), 'elev': z['elev'].astype(int), 'x0': x0, 'x1': x1, 'y0': y0, 'y1': y1}


def coarse(case, name, weather):
    """The prompt grid: dominant fuel model, share that is not wildland fuel, mean elevation per 300 m cell."""
    hourly = hourly_weather(case, name, weather)
    win = window(case, mean_wind_from(hourly_weather(case, name, next(iter(case['weather'])))[1:]))    # one window per case: that of its first weather source
    L = landscape(name); k = COARSE // FINE; n = round(WINDOW / COARSE)
    c0 = round((win['x0'] - L['x0']) / FINE); r0 = round((L['y1'] - win['y1']) / FINE)
    fuel = L['fuel'][r0:r0 + n * k, c0:c0 + n * k].reshape(n, k, n, k).transpose(0, 2, 1, 3).reshape(n, n, k * k)
    ke = COARSE // ELEV
    elev = L['elev'][r0 // 2:r0 // 2 + n * ke, c0 // 2:c0 // 2 + n * ke].reshape(n, ke, n, ke).mean(axis=(1, 3))
    known = np.where(np.isin(fuel, list(FUELS)), fuel, WATER)          # outside the data (sea): open water
    dominant = np.array([[np.bincount(cell).argmax() for cell in row] for row in known])
    nonfuel = (known < 100).mean(axis=2)
    return {'window': win, 'n': n, 'dominant': dominant, 'nonfuel': nonfuel, 'elev': elev, 'hourly': hourly,
            'ign_row': int(win['y1'] // COARSE), 'ign_col': int(-win['x0'] // COARSE)}


def waf(depth_ft):
    """Unsheltered mid-flame wind adjustment factor from the fuel bed depth (Albini and Baughman 1979, as in Andrews 2012)."""
    return 1.83 / math.log((20 + .36 * depth_ft) / (.13 * depth_ft))


def length_to_breadth(midflame_kmh):
    """Anderson (1983) as used in FARSITE and BehavePlus, mid-flame wind; capped at 8."""
    u = midflame_kmh / 1.609344
    return min(8.0, .936 * math.exp(.2566 * u) + .461 * math.exp(-.1548 * u) - .397)


def moisture(case, hourly):
    """Fixed values if the case has them (Palisades: those of the physics models); else the rule of PROTOCOL.md."""
    if 'fuel_moisture' in case:
        return case['fuel_moisture']
    driest = min(hourly[1:], key=lambda h: h['rh_pct']); rh = driest['rh_pct']; tf = driest['temp_c'] * 9 / 5 + 32
    if rh < 10: emc = .03229 + .281073 * rh - .000578 * rh * tf            # Simard (1968)
    elif rh < 50: emc = 2.22749 + .160107 * rh - .014784 * tf
    else: emc = 21.0606 + .005565 * rh * rh - .00035 * rh * tf - .483199 * rh
    one = max(2, round(emc + 1))
    return {'dead_1h_pct': one, 'dead_10h_pct': one + 1, 'dead_100h_pct': one + 3, 'live_herbaceous_pct': 30, 'live_woody_pct': 70,
            'note': 'Not measured. Dead fuel: equilibrium moisture at the driest forecast hour plus one point. Live fuel: fixed dry-season values.'}


def blind_inputs(case, name, weather):
    """The format of the first blind run (claude_inputs_<weather>.json): fuel shares and a terrain summary, no map."""
    L = landscape(name); hourly = hourly_weather(case, name, weather)
    row, col = round(L['y1'] / FINE - .5), round(-L['x0'] / FINE - .5)
    label = lambda c: f'{FUELS[c][0]} {FUELS[c][1]}' if c in FUELS else f'FBFM40 code {c}'
    def shares(radius):
        r = int(radius / FINE); part = L['fuel'][max(0, row - r):row + r, max(0, col - r):col + r]; part = part[part > 0]
        codes, counts = np.unique(part, return_counts=True)
        return [{'fuel_model': label(int(c)), 'share': round(int(n) / part.size, 3)} for n, c in sorted(zip(counts, codes), reverse=True)[:8]]
    er, ec = row // 2, col // 2
    gy, gx = np.gradient(L['elev'].astype(float), ELEV); sy, sx = -gy[er, ec], gx[er, ec]          # rows run north to south
    slope = math.degrees(math.atan(math.hypot(sx, sy))); aspect = math.degrees(math.atan2(-sx, -sy)) % 360
    near = L['elev'][max(0, er - 133):er + 133, max(0, ec - 133):ec + 133]
    return {'ignition': {'lon': case['ignition']['lon'], 'lat': case['ignition']['lat'], 'time_local': start_local(case), 'place': case['place']},
            'weather_source': weather_source(case, weather), 'hourly_weather': hourly, 'fuel_moisture_assumed': moisture(case, hourly),
            f"fuels_landfire_{case['landfire']['label']}": {'at_ignition': label(int(L['fuel'][row, col])), 'within_2km': shares(2000), 'within_8km': shares(8000)},
            'terrain_landfire': {'elevation_at_ignition_m': int(L['elev'][er, ec]), 'slope_at_ignition_deg': round(slope),
                                 'aspect_at_ignition': ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][int(((aspect + 22.5) % 360) // 45)] if slope >= 1 else 'flat',
                                 'elevation_range_8km_m': [int(near.min()), int(near.max())], 'setting': case['setting']},
            'no_suppression': 'Predict the unsuppressed spread; ignore fire-fighting.', 'predict_hours': case['predict_hours']}


def grid_inputs(case, name, weather):
    """The refined format: the same facts plus a coarse map of fuels and terrain, wind at flame height, and a cell grid to answer on."""
    G = coarse(case, name, weather); n = G['n']; hourly = G['hourly']; win = G['window']
    lon, lat = case['ignition']['lon'], case['ignition']['lat']; kx, ky = scale(lat)
    codes, counts = np.unique(G['dominant'], return_counts=True)
    burnable = [int(c) for _, c in sorted(zip(counts, codes), reverse=True) if c >= 100]
    symbol = {**{c: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[k] for k, c in enumerate(burnable)}, **NB_SYMBOL}
    share = {int(c): int(v) / n / n for c, v in zip(codes, counts)}
    legend = []
    for c in burnable + [int(c) for c in codes if c < 100]:
        code, text, depth = FUELS[c]
        entry = {'symbol': symbol[c], 'fuel_model': code, 'description': text, 'share_of_cells': round(share[c], 3)}
        if depth:
            entry['fuel_bed_depth_m'] = round(depth * .3048, 2)
            entry['midflame_wind_factor_unsheltered'] = round(waf(depth), 2)
        legend.append(entry)
    block = lambda items: ' '.join(''.join(items[k:k + 10]) for k in range(0, n, 10))
    fuel_rows = [f'r{r:02d} ' + block([symbol[int(c)] for c in G['dominant'][r]]) for r in range(n)]
    nonfuel_rows = [f'r{r:02d} ' + block([str(min(9, int(v * 10))) for v in G['nonfuel'][r]]) for r in range(n)]
    elev_rows = [f'r{r:02d} ' + ' '.join(f'{round(v / 10):3d}' for v in G['elev'][r]) for r in range(n)]
    weather_rows = []
    for h in hourly:
        w20 = h['wind_10m_kmh'] * .87
        weather_rows.append({**h, 'wind_to_deg': round((h['wind_from_deg'] + 180) % 360), 'wind_20ft_kmh': round(w20, 1),
                             'gust_20ft_kmh': round(h['gust_10m_kmh'] * .87, 1)})
    reference = [{'midflame_wind_kmh': u, 'length_to_breadth': round(length_to_breadth(u), 1)} for u in (2, 4, 6, 8, 10, 12, 14)]
    return {'ignition': {'lon': lon, 'lat': lat, 'time_local': start_local(case), 'place': case['place'],
                         'row': G['ign_row'], 'col': G['ign_col']},
            'weather_source': weather_source(case, weather),
            'wind_note': 'wind_10m is the open wind 10 m above ground. wind_20ft = 0.87 x wind_10m is the wind fire behaviour models start from. '
                         'The wind at flame height is wind_20ft times the mid-flame factor of the fuel (legend; unsheltered). Under a closed tree canopy the factor is about 0.1 to 0.2.',
            'hourly_weather': weather_rows, 'fuel_moisture_assumed': moisture(case, hourly),
            'length_to_breadth_reference': {'note': 'Length-to-breadth ratio of a free-burning fire on flat, uniform fuel in steady wind (Anderson 1983, as used in FARSITE and BehavePlus). '
                                                    'From about 14 km/h the ratio is capped at 8. Shifting wind, terrain and spotting widen real fires.', 'table': reference},
            'grid': {'cell_m': COARSE, 'rows': n, 'cols': n, 'row_0': 'northern edge', 'col_0': 'western edge',
                     'cell_centre': f'east of ignition [m] = (col - {G["ign_col"]}) * {COARSE}; north of ignition [m] = ({G["ign_row"]} - row) * {COARSE}',
                     'west_edge_lon': round(lon + win['x0'] / kx, 5), 'east_edge_lon': round(lon + win['x1'] / kx, 5),
                     'south_edge_lat': round(lat + win['y0'] / ky, 5), 'north_edge_lat': round(lat + win['y1'] / ky, 5)},
            'fuel_legend': legend,
            'fuel_grid': {'note': f'Dominant fuel model of each cell (LANDFIRE {case["landfire"]["label"]}). One symbol per cell, {n} per row, in blocks of ten columns (c00-c09, c10-c19, ...).',
                          'rows': fuel_rows},
            'not_wildland_fuel_grid': {'note': 'Tenths of each cell that carry no wildland fuel model (buildings and streets, water, bare ground, fields): 0 = under 10 %, 9 = 90 % or more. Same layout.',
                                       'rows': nonfuel_rows},
            'elevation_grid': {'note': 'Mean elevation of each cell in tens of metres (41 = about 410 m). One number per cell, columns c00 onwards.', 'rows': elev_rows},
            'no_suppression': 'Predict the unsuppressed spread; ignore fire-fighting.', 'horizon_hours': 12, 'check_hours': case['predict_hours']}


def build(name):
    case = CASES['cases'][name]
    for weather in case['weather']:
        if name != 'palisades':                         # the first blind Palisades inputs stay as they were (claude_inputs_<weather>.json)
            (case_dir(name) / f'inputs_blind_{weather}.json').write_text(json.dumps(blind_inputs(case, name, weather), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        (case_dir(name) / f'inputs_grid_{weather}.json').write_text(json.dumps(grid_inputs(case, name, weather), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        print('built', name, weather)


def show(name):
    case = CASES['cases'][name]
    g = grid_inputs(case, name, next(iter(case['weather'])))
    print(json.dumps(g['ignition']), json.dumps(g['grid']))
    for entry in g['fuel_legend']: print(entry)
    for key in ('fuel_grid', 'not_wildland_fuel_grid', 'elevation_grid'): print('\n'.join(g[key]['rows']))


if __name__ == '__main__':
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8')  # type: ignore[union-attr]
    command, names = sys.argv[1], sys.argv[2:] or list(CASES['cases'])
    for case_name in names:
        {'fetch': fetch, 'build': build, 'show': show}[command](case_name)
