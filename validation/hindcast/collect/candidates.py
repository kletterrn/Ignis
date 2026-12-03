"""Candidate fires for the hindcast, from two open registers of mapped burn scars.

    uv run --with tzdata python validation/hindcast/collect/candidates.py

United States: WFIGS Interagency Fire Perimeters (NIFC). Each perimeter carries the IRWIN record of
the incident: discovery date and time (UTC), point of origin, fuel group. Europe: EFFIS burnt areas
(yearly MODIS/VIIRS layers), which give a satellite-mapped scar and a first-detection date, but no
outbreak time or place.

Writes collect/candidates.json: every fire that passes the selection rules below, in the order in
which research.py works through them. The rules are fixed here, before any fire is researched or run,
so that the selection does not depend on how a fire turns out in the model.

US rules: wildfire (not prescribed), discovered 2020-2025 (FIRMS yearly files exist), mapped scar
250-20,000 acres (about 100-8,100 ha: large enough to be reported, small enough for the 20 km model
area), discovery time and point of origin recorded, point of origin within 2 km of the perimeter's
bounding box, fuel group not "Nonburnable", not Alaska, Hawaii or Puerto Rico, discovery time not
exactly midnight local time (a date entered without a time).
Europe rules: EFFIS polygon of 100-8,000 ha, first detection 2017-2025, in a country of the EU, EFTA or
the UK (where EFFIS mapping and public fire-service reporting are best), main land cover not farmland.
Order: round-robin over fuel classes; within a class round-robin over countries (Europe), larger scars
first; US and Europe alternating 2:1. The first 2,400 in this order are kept. Nothing about weather,
model results or press coverage enters the order.
"""
import datetime as dt
import json
import math
import pathlib
import sys
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve().parent
CACHE = HERE / '.cache'
WFIGS = 'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters/FeatureServer/0/query'
EFFIS = 'https://maps.effis.emergency.copernicus.eu/effis'
UA = {'User-Agent': 'Ignis-hindcast-collector/1.0 (open wildfire research)'}

WFIGS_FIELDS = ['poly_IncidentName', 'poly_GISAcres', 'poly_IRWINID', 'poly_DateCurrent', 'attr_IrwinID', 'attr_IncidentName',
                'attr_FireDiscoveryDateTime', 'attr_InitialLatitude', 'attr_InitialLongitude', 'attr_POOState', 'attr_POOCounty',
                'attr_POOCity', 'attr_PredominantFuelGroup', 'attr_PrimaryFuelModel', 'attr_FireCause', 'attr_UniqueFireIdentifier',
                'attr_IncidentSize', 'attr_FinalAcres', 'attr_IsCpxChild', 'attr_CpxName', 'attr_POOProtectingAgency']


def get(url, params=None, binary=False, tries=4):
    if params:
        url = url + '?' + urllib.parse.urlencode(params)
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as response:
                body = response.read()
                return body if binary else body.decode('utf-8')
        except Exception as error:  # noqa: BLE001 - network errors of every kind are retried
            if attempt == tries - 1:
                raise
            print('  retry', url[:120], error, file=sys.stderr)
            time.sleep(3 * (attempt + 1))


# ---- US time zones: state of the point of origin, split states by longitude/latitude -------------------
STATE_TZ = {'AL': 'America/Chicago', 'AZ': 'America/Phoenix', 'AR': 'America/Chicago', 'CA': 'America/Los_Angeles', 'CO': 'America/Denver',
            'CT': 'America/New_York', 'DE': 'America/New_York', 'FL': 'America/New_York', 'GA': 'America/New_York', 'ID': 'America/Boise',
            'IL': 'America/Chicago', 'IN': 'America/Indiana/Indianapolis', 'IA': 'America/Chicago', 'KS': 'America/Chicago', 'KY': 'America/New_York',
            'LA': 'America/Chicago', 'ME': 'America/New_York', 'MD': 'America/New_York', 'MA': 'America/New_York', 'MI': 'America/Detroit',
            'MN': 'America/Chicago', 'MS': 'America/Chicago', 'MO': 'America/Chicago', 'MT': 'America/Denver', 'NE': 'America/Chicago',
            'NV': 'America/Los_Angeles', 'NH': 'America/New_York', 'NJ': 'America/New_York', 'NM': 'America/Denver', 'NY': 'America/New_York',
            'NC': 'America/New_York', 'ND': 'America/Chicago', 'OH': 'America/New_York', 'OK': 'America/Chicago', 'OR': 'America/Los_Angeles',
            'PA': 'America/New_York', 'RI': 'America/New_York', 'SC': 'America/New_York', 'SD': 'America/Chicago', 'TN': 'America/Chicago',
            'TX': 'America/Chicago', 'UT': 'America/Denver', 'VT': 'America/New_York', 'VA': 'America/New_York', 'WA': 'America/Los_Angeles',
            'WV': 'America/New_York', 'WI': 'America/Chicago', 'WY': 'America/Denver'}


def us_timezone(state, lon, lat):
    if state == 'ID' and lat > 45.5:
        return 'America/Los_Angeles'
    if state == 'OR' and lon > -117.6 and lat < 44.5:
        return 'America/Boise'
    if state == 'TX' and lon < -104.9:
        return 'America/Denver'
    if state == 'FL' and lon < -85.0:
        return 'America/Chicago'
    if state in ('NE', 'KS') and lon < -101.5:
        return 'America/Denver'
    if state in ('SD',) and lon < -100.6:
        return 'America/Denver'
    if state in ('ND',) and lon < -101.5 and lat < 47.5:
        return 'America/Denver'
    if state == 'TN' and lon > -85.3:
        return 'America/New_York'
    if state == 'KY' and lon < -86.0:
        return 'America/Chicago'
    if state == 'NV' and lon > -114.2 and lat > 40.5:
        return 'America/Denver'
    return STATE_TZ.get(state, 'America/Denver')


COUNTRY_TZ = {'PT': 'Europe/Lisbon', 'ES': 'Europe/Madrid', 'FR': 'Europe/Paris', 'IT': 'Europe/Rome', 'GR': 'Europe/Athens', 'UK': 'Europe/London',
              'GB': 'Europe/London', 'IE': 'Europe/Dublin', 'DE': 'Europe/Berlin', 'NL': 'Europe/Amsterdam', 'BE': 'Europe/Brussels', 'PL': 'Europe/Warsaw',
              'CZ': 'Europe/Prague', 'AT': 'Europe/Vienna', 'CH': 'Europe/Zurich', 'DK': 'Europe/Copenhagen', 'SE': 'Europe/Stockholm', 'NO': 'Europe/Oslo',
              'FI': 'Europe/Helsinki', 'HR': 'Europe/Zagreb', 'SI': 'Europe/Ljubljana', 'HU': 'Europe/Budapest', 'SK': 'Europe/Bratislava',
              'RO': 'Europe/Bucharest', 'BG': 'Europe/Sofia', 'CY': 'Asia/Nicosia', 'TR': 'Europe/Istanbul', 'AL': 'Europe/Tirane', 'MK': 'Europe/Skopje',
              'ME': 'Europe/Podgorica', 'RS': 'Europe/Belgrade', 'BA': 'Europe/Sarajevo', 'LV': 'Europe/Riga', 'LT': 'Europe/Vilnius', 'EE': 'Europe/Tallinn',
              'UA': 'Europe/Kyiv', 'MT': 'Europe/Malta', 'LU': 'Europe/Luxembourg'}
COUNTRY_NAME = {'PT': 'Portugal', 'ES': 'Spain', 'FR': 'France', 'IT': 'Italy', 'GR': 'Greece', 'UK': 'United_Kingdom', 'GB': 'United_Kingdom',
                'IE': 'Ireland', 'DE': 'Germany', 'NL': 'Netherlands', 'BE': 'Belgium', 'PL': 'Poland', 'CZ': 'Czech_Republic', 'AT': 'Austria',
                'CH': 'Switzerland', 'DK': 'Denmark', 'SE': 'Sweden', 'NO': 'Norway', 'FI': 'Finland', 'HR': 'Croatia', 'SI': 'Slovenia',
                'HU': 'Hungary', 'SK': 'Slovakia', 'RO': 'Romania', 'BG': 'Bulgaria', 'CY': 'Cyprus', 'TR': 'Turkey', 'AL': 'Albania',
                'MK': 'North_Macedonia', 'ME': 'Montenegro', 'RS': 'Serbia', 'BA': 'Bosnia_and_Herzegovina', 'LV': 'Latvia', 'LT': 'Lithuania',
                'EE': 'Estonia', 'UA': 'Ukraine', 'MT': 'Malta', 'LU': 'Luxembourg'}


def slug(text):
    out = ''.join(ch.lower() if ch.isalnum() else '-' for ch in text.encode('ascii', 'ignore').decode()).strip('-')
    while '--' in out:
        out = out.replace('--', '-')
    return out or 'fire'


# ---- fuel classes -------------------------------------------------------------------------------------
def us_fuel(group, model):
    model = (model or '').lower()
    if 'hardwood litter' in model or 'hardwood slash' in model:
        return 'broadleaf'
    if 'grass' in model and 'timber' not in model:
        return 'grass'
    if 'chaparral' in model or 'brush' in model or 'southern rough' in model:
        return 'shrub'
    if 'timber' in model or 'slash' in model:
        return 'conifer'
    return {'Grass': 'grass', 'Grass-Shrub': 'grass-shrub', 'Brush': 'shrub', 'Timber': 'conifer', 'Slash': 'conifer'}.get(group or '', 'unknown')


def effis_fuel(props):
    share = {key: float(props.get(key) or 0) for key in ('BROADLEA', 'CONIFER', 'MIXED', 'SCLEROPH', 'TRANSIT', 'OTHERNATLC', 'AGRIAREAS')}
    best = max(share, key=share.get)
    return {'BROADLEA': 'broadleaf', 'CONIFER': 'conifer', 'MIXED': 'mixed-forest', 'SCLEROPH': 'shrub', 'TRANSIT': 'shrub',
            'OTHERNATLC': 'heath-grass', 'AGRIAREAS': 'agricultural'}[best], {k: round(v) for k, v in share.items() if v >= 0.5}


# ---- United States ------------------------------------------------------------------------------------
def wfigs_candidates():
    where = ("attr_IncidentTypeCategory='WF' AND poly_GISAcres>=250 AND poly_GISAcres<=20000 AND attr_InitialLatitude IS NOT NULL "
             "AND attr_FireDiscoveryDateTime IS NOT NULL AND attr_FireDiscoveryDateTime >= DATE '2020-01-01' AND attr_FireDiscoveryDateTime < DATE '2026-01-01'")
    cache = CACHE / 'wfigs.json'
    if cache.exists():
        rows = json.loads(cache.read_text(encoding='utf-8'))
    else:
        rows = wfigs_download(where)
        CACHE.mkdir(exist_ok=True)
        cache.write_text(json.dumps(rows), encoding='utf-8')
    return wfigs_select(rows)


def wfigs_download(where):
    rows, offset = [], 0
    while True:
        page = json.loads(get(WFIGS, {'where': where, 'outFields': ','.join(WFIGS_FIELDS) + ',OBJECTID', 'returnGeometry': 'true', 'returnExtentOnly': 'false',
                                      'maxAllowableOffset': '0.01', 'geometryPrecision': '3', 'resultOffset': offset, 'resultRecordCount': 1000,
                                      'orderByFields': 'OBJECTID', 'f': 'json'}))
        features = page.get('features', [])
        rows += features
        print(f'WFIGS: {len(rows)} perimeters', file=sys.stderr)
        if len(features) < 1000:
            break
        offset += 1000
    return rows


def wfigs_select(rows):
    out, seen = [], set()
    for feature in rows:
        a = feature['attributes']
        state = (a.get('attr_POOState') or '').replace('US-', '')
        irwin = (a.get('poly_IRWINID') or a.get('attr_IrwinID') or '').strip('{}').lower()
        if not irwin or irwin in seen or state in ('AK', 'HI', 'PR', ''):
            continue
        if a.get('attr_PredominantFuelGroup') == 'Nonburnable':
            continue
        lon, lat = a['attr_InitialLongitude'], a['attr_InitialLatitude']
        rings = (feature.get('geometry') or {}).get('rings') or []
        points = [p for ring in rings for p in ring]
        if not points:
            continue
        lons, lats = [p[0] for p in points], [p[1] for p in points]
        pad_lat, pad_lon = 2000 / 111195, 2000 / (111195 * math.cos(math.radians(lat)))
        if not (min(lons) - pad_lon <= lon <= max(lons) + pad_lon and min(lats) - pad_lat <= lat <= max(lats) + pad_lat):
            continue
        tz = us_timezone(state, lon, lat)
        start = dt.datetime.fromtimestamp(a['attr_FireDiscoveryDateTime'] / 1000, dt.timezone.utc)
        local = start.astimezone(ZoneInfo(tz))
        if local.hour == 0 and local.minute == 0:
            continue
        seen.add(irwin)
        name = (a.get('attr_IncidentName') or a.get('poly_IncidentName') or 'Unnamed').strip()
        fuel = us_fuel(a.get('attr_PredominantFuelGroup'), a.get('attr_PrimaryFuelModel'))
        out.append({'id': f'us-{slug(name)}-{state.lower()}-{start.year}', 'region': 'US', 'name': f'{name.title()} Fire ({state}) {start.year}', 'incidentName': name,
                    'state': state, 'county': a.get('attr_POOCounty'), 'city': a.get('attr_POOCity'), 'country': 'United_States', 'timezone': tz,
                    'irwinId': irwin, 'uniqueFireId': a.get('attr_UniqueFireIdentifier'), 'complex': a.get('attr_CpxName'),
                    'discoveryUtc': start.strftime('%Y-%m-%dT%H:%M:%SZ'), 'discoveryLocal': local.strftime('%Y-%m-%d %H:%M %Z'),
                    'origin': [round(lon, 5), round(lat, 5)], 'scarAcres': round(a['poly_GISAcres'], 1), 'scarHa': round(a['poly_GISAcres'] * 0.404686, 1),
                    'fuelGroup': a.get('attr_PredominantFuelGroup'), 'fuelModel': a.get('attr_PrimaryFuelModel'), 'fuelClass': fuel,
                    'cause': a.get('attr_FireCause'), 'agency': a.get('attr_POOProtectingAgency'),
                    'bbox': [round(min(lons), 4), round(min(lats), 4), round(max(lons), 4), round(max(lats), 4)]})
    # Same name, state and year twice (two incidents): make the ids unique.
    counts = {}
    for item in out:
        counts[item['id']] = counts.get(item['id'], 0) + 1
        if counts[item['id']] > 1:
            item['id'] += f'-{counts[item["id"]]}'
    return out


# ---- Europe --------------------------------------------------------------------------------------------
EUROPE_TILES = [(-10.5, 34.5, 3.5, 44.5), (-10.5, 44.5, 3.5, 61.0), (3.5, 34.5, 16.0, 44.5), (3.5, 44.5, 16.0, 56.0), (3.5, 56.0, 32.0, 71.0),
                (16.0, 34.5, 30.0, 44.5), (16.0, 44.5, 32.0, 56.0), (30.0, 34.5, 45.0, 44.5)]


EUROPE_COUNTRIES = {'PT', 'ES', 'FR', 'IT', 'GR', 'UK', 'GB', 'IE', 'DE', 'NL', 'BE', 'LU', 'PL', 'CZ', 'SK', 'AT', 'CH', 'DK', 'SE', 'NO', 'FI',
                    'HR', 'SI', 'HU', 'RO', 'BG', 'CY', 'LV', 'LT', 'EE', 'MT'}


def effis_candidates():
    out, seen = [], set()
    for year in range(2017, 2026):
        for tile in EUROPE_TILES:
            cache = CACHE / f'effis-{year}-{"_".join(str(v) for v in tile)}.json'
            if cache.exists():
                body = cache.read_text(encoding='utf-8')
            else:
                body = get(EFFIS, {'service': 'WFS', 'version': '1.1.0', 'request': 'GetFeature', 'typename': f'ms:modis.ba.poly.{year}',
                                   'bbox': ','.join(str(v) for v in tile), 'outputFormat': 'geojson'})
                CACHE.mkdir(exist_ok=True)
                cache.write_text(body, encoding='utf-8')
            try:
                features = json.loads(body).get('features', [])
            except json.JSONDecodeError:
                print(f'  EFFIS {year} {tile}: not JSON', file=sys.stderr)
                continue
            for feature in features:
                p = feature['properties']
                area = float(p.get('AREA_HA') or 0)
                if not 100 <= area <= 8000 or str(p['id']) in seen:
                    continue
                firedate = (p.get('FIREDATE') or '')[:19]
                if not firedate.startswith(str(year)):
                    continue
                seen.add(str(p['id']))
                geometry = feature.get('geometry') or {}
                if geometry.get('type') not in ('Polygon', 'MultiPolygon') or not geometry.get('coordinates'):
                    continue
                polys = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
                points = [pt for poly in polys for ring in poly for pt in ring]
                lons, lats = [pt[0] for pt in points], [pt[1] for pt in points]
                centre = [round((min(lons) + max(lons)) / 2, 4), round((min(lats) + max(lats)) / 2, 4)]
                country = p.get('COUNTRY') or '??'
                if country not in EUROPE_COUNTRIES:
                    continue
                fuel, shares = effis_fuel(p)
                if fuel == 'agricultural':
                    continue
                place = p.get('COMMUNE') or p.get('PROVINCE') or country
                out.append({'id': f'eu-{slug(place)}-{country.lower()}-{year}-{p["id"]}', 'region': 'EU', 'name': f'{place} ({country}) {year}',
                            'country': COUNTRY_NAME.get(country, country), 'countryCode': country, 'province': p.get('PROVINCE'), 'commune': p.get('COMMUNE'),
                            'timezone': COUNTRY_TZ.get(country, 'Europe/Paris'), 'effis': {'year': year, 'ids': [str(p['id'])], 'near': centre},
                            'effisFireDateUtc': firedate.replace(' ', 'T') + 'Z', 'effisLastUpdate': (p.get('LASTUPDATE') or '')[:10],
                            'scarHa': round(area), 'landCoverShares': shares, 'fuelClass': fuel,
                            'bbox': [round(min(lons), 4), round(min(lats), 4), round(max(lons), 4), round(max(lats), 4)]})
        print(f'EFFIS {year}: {len(out)} polygons so far', file=sys.stderr)
    return out


def interleave(items, key, inner=None):
    groups = {}
    for item in sorted(items, key=lambda x: -x['scarHa']):
        groups.setdefault(key(item), []).append(item)
    order, lists = [], [interleave(group, inner) if inner else group for group in groups.values()]
    while any(lists):
        for group in lists:
            if group:
                order.append(group.pop(0))
    return order


def main():
    us, eu = wfigs_candidates(), effis_candidates()
    us_order, eu_order = interleave(us, lambda x: x['fuelClass']), interleave(eu, lambda x: x['fuelClass'], lambda x: x['countryCode'])
    merged = []
    while us_order or eu_order:
        merged += [us_order.pop(0) for _ in range(2) if us_order]
        if eu_order:
            merged.append(eu_order.pop(0))
    merged = merged[:2400]
    for rank, item in enumerate(merged, 1):
        item['rank'] = rank
    out = {'generated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
           'note': 'Candidates for the hindcast, selected and ordered by the fixed rules in candidates.py before any research or model run. Not yet fires of the data set: see fires.json and COLLECTION.md.',
           'sources': {'US': WFIGS.replace('/query', ''), 'EU': EFFIS + ' (WFS, layers ms:modis.ba.poly.<year>)'},
           'counts': {'US': len(us), 'EU': len(eu)}, 'candidates': merged}
    (HERE / 'candidates.json').write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    fuels = {}
    for item in merged:
        fuels[(item['region'], item['fuelClass'])] = fuels.get((item['region'], item['fuelClass']), 0) + 1
    print(f'{len(us)} US and {len(eu)} European candidates', sorted(fuels.items()), file=sys.stderr)


if __name__ == '__main__':
    main()
