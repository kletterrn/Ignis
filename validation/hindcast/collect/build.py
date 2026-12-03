"""Turns researched candidates into fires of the hindcast (fires.json) by fixed admission rules.

    uv run --no-project --with tzdata python validation/hindcast/collect/build.py

Reads candidates.json and research/<id>.json; writes the collected fires into ../fires.json (the 22
fires researched by hand before stay first and unchanged), US perimeters into ../inputs/, and
admission.json: for every researched candidate whether it was admitted and, if not, why.

A candidate is admitted when, after research:
  1. the sources describe the same fire (Claude's same_event.confident, and for Europe an outbreak no
     later than 12 h after and no earlier than 5 days before the first EFFIS detection);
  2. an outbreak time is documented: the IRWIN discovery time (US), or a quoted alarm / first-report
     time (Europe);
  3. a mapped scar exists (WFIGS perimeter or EFFIS polygon; given by the candidate);
  4. at least one burned-area report has a clock time between 15 minutes and 48 hours after the
     documented outbreak.
An admitted fire is *verified* when its outbreak time is verified (IRWIN record, or the quote found
on the cited page) and at least one of its timed reports is verified (figure and time quotes found
on the cited page). For a verified fire only the verified reports are used. Unverified fires are run
and listed, but do not count toward any criterion.
Role: decided at admission, before any run, from the id alone: tuning when the first byte of
sha256(id) is below 51 (one in five), control otherwise.
"""
import datetime as dt
import hashlib
import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
HINDCAST = HERE.parent
WFIGS = 'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters/FeatureServer/0/query'
HA = {'ha': 1.0, 'acres': 0.40468564, 'km2': 100.0}
WINDOW = (0.25, 48.0)


def parse(value):
    return dt.datetime.strptime(value, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=dt.timezone.utc)


def role_of(fire_id):
    return 'tuning' if hashlib.sha256(fire_id.encode()).digest()[0] < 51 else 'control'


def wfigs_record_url(irwin):
    return WFIGS + '?' + urllib.parse.urlencode({'where': f"poly_IRWINID='{{{irwin.upper()}}}' OR attr_IrwinID='{{{irwin.upper()}}}'", 'outFields': '*', 'f': 'html'})


def wfigs_perimeter(candidate):
    target = HINDCAST / 'inputs' / f"perimeter-{candidate['id']}.geojson"
    if target.exists():
        return True
    where = f"poly_IRWINID='{{{candidate['irwinId'].upper()}}}' OR poly_IRWINID='{{{candidate['irwinId']}}}' OR attr_IrwinID='{{{candidate['irwinId'].upper()}}}'"
    url = WFIGS + '?' + urllib.parse.urlencode({'where': where, 'outFields': 'poly_IncidentName,poly_GISAcres,poly_IRWINID,poly_DateCurrent,poly_MapMethod',
                                                'returnGeometry': 'true', 'maxAllowableOffset': '0.0002', 'geometryPrecision': '5', 'outSR': '4326', 'f': 'geojson'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Ignis-hindcast-collector/1.0'}), timeout=120) as response:
                body = json.loads(response.read().decode('utf-8'))
            break
        except Exception as error:  # noqa: BLE001
            if attempt == 3:
                print(f"  perimeter {candidate['id']}: {error}", file=sys.stderr)
                return False
            time.sleep(3 * (attempt + 1))
    features = [f for f in body.get('features', []) if f.get('geometry')]
    if not features:
        return False
    keep = []
    for feature in features:
        p = feature['properties']
        keep.append({'type': 'Feature', 'properties': {'id': candidate['irwinId'], 'NAME': p.get('poly_IncidentName'), 'AREA_HA': round((p.get('poly_GISAcres') or 0) * HA['acres'], 1),
                                                       'MAPMETHOD': p.get('poly_MapMethod'), 'DATECURRENT': p.get('poly_DateCurrent')}, 'geometry': feature['geometry']})
    collection = {'type': 'FeatureCollection', 'source': 'NIFC WFIGS Interagency Fire Perimeters (https://data-nifc.opendata.arcgis.com/), final mapped perimeter of the incident, simplified to about 20 m; public domain (US Government)', 'features': keep}
    target.write_text(json.dumps(collection, separators=(',', ':')), encoding='utf-8')
    return True


def fuel_types(candidate, submission, verification):
    fuel = (submission or {}).get('fuel') or {}
    words = (fuel.get('description') or '').lower() + ' ' + (candidate.get('fuelModel') or '').lower()
    cls = fuel.get('class') if fuel.get('class') not in (None, '', 'unknown') else None
    register = candidate.get('fuelClass')
    base = cls or {'grass-shrub': 'grass', 'heath-grass': 'heath', 'mixed-forest': 'mixed', 'unknown': None}.get(register, register)
    out = set()
    if base == 'conifer':
        out.add('pine' if 'pine' in words else 'conifer')
    elif base:
        out.add(base)
    if register == 'grass-shrub' and not cls:
        out.add('shrub')
    if 'heath' in words or 'moor' in words or 'heather' in words or 'gorse' in words:
        out.add('heath')
    return sorted(out) or ['unknown']


def admit(candidate, record):
    s, v = record.get('submission'), record.get('verification')
    if not s or not v:
        return None, 'no submission (research ended without a result)'
    if not s['same_event']['confident']:
        return None, 'sources do not clearly describe this fire: ' + s['same_event']['reason'][:200]
    sources = []
    if candidate['region'] == 'US':
        start_utc, start_verified = candidate['discoveryUtc'], True
        start_basis = f"Discovery {candidate['discoveryLocal']} in the IRWIN incident record ({candidate['irwinId']}), via NIFC WFIGS Interagency Fire Perimeters"
        start_source = {'publisher': 'NIFC WFIGS / IRWIN', 'url': wfigs_record_url(candidate['irwinId']), 'field': 'attr_FireDiscoveryDateTime'}
        ignition = {'lon': candidate['origin'][0], 'lat': candidate['origin'][1], 'radiusM': 30,
                    'basis': 'point of origin in the IRWIN incident record (attr_InitialLongitude/Latitude), as reported; precision not stated', 'source': start_source}
        o = s.get('outbreak') or {}
        if o.get('found') and (v.get('outbreak') or {}).get('utc'):
            start_basis += f"; a source gives {o['local_time']} ({o['kind']}, {o['url']})"
    else:
        o, ov = s.get('outbreak') or {}, v.get('outbreak') or {}
        if not o.get('found') or not ov.get('utc'):
            return None, 'no outbreak time found'
        start = parse(ov['utc'])
        detected = dt.datetime.strptime(candidate['effisFireDateUtc'][:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=dt.timezone.utc)
        if not detected - dt.timedelta(days=5) <= start <= detected + dt.timedelta(hours=12):
            return None, f"outbreak {ov['utc']} does not fit the first EFFIS detection {candidate['effisFireDateUtc']}"
        start_utc, start_verified = ov['utc'], ov['verified']
        start_basis = f"{o['kind']} {o['local_time']} local ({v['timezone']}): \"{o['quote'][:300]}\" ({o['publisher']})"
        start_source = {'publisher': o['publisher'], 'url': o['url'], 'quote': o['quote'], 'timeQuote': o.get('time_quote'), 'verified': ov['verified'], 'check': ov['how']}
        p, pv = s.get('place') or {}, v.get('place') or {}
        if p.get('lat') is not None and p.get('lon') is not None and pv.get('verified'):
            ignition = {'lon': round(p['lon'], 5), 'lat': round(p['lat'], 5), 'radiusM': 30, 'basis': f"coordinates given by {p['publisher']}: {p['description'][:200]}",
                        'source': {'url': p['url'], 'quote': p['quote']}}
        else:
            ignition = {'basis': 'not documented as coordinates' + (f"; described as: {p['description'][:200]} ({p.get('publisher')})" if p.get('description') else '')}
    start = parse(start_utc)
    reports = []
    for report, check in zip(s.get('area_reports') or [], v.get('reports') or []):
        if not check.get('utc'):
            continue
        hours = round((parse(check['utc']) - start).total_seconds() / 3600, 2)
        ha = round(report['value'] * HA[report['unit']], 1)
        sources.append(report['url'])
        reports.append({'hours': hours, 'ha': ha, 'utc': check['utc'], 'verified': check['verified'], 'check': check['how'],
                        'basis': f"{report['value']:g} {report['unit']} at {report['local_time']} local ({report['time_basis']}), {report['publisher']} {report['published']}: \"{report['quote'][:240]}\"",
                        'source': {'publisher': report['publisher'], 'published': report['published'], 'url': report['url'], 'quote': report['quote'], 'timeQuote': report['time_quote']}})
    timed = [r for r in reports if WINDOW[0] <= r['hours'] <= WINDOW[1] and r['ha'] > 0]
    if not timed:
        return None, f"no area report between {WINDOW[0]} and {WINDOW[1]} h after the outbreak ({len(reports)} reports outside the window or without a time)"
    verified_reports = [r for r in timed if r['verified']]
    verified = start_verified and bool(verified_reports)
    use = verified_reports if verified else timed
    use.sort(key=lambda r: r['hours'])
    deduped = []
    for r in use:
        if deduped and abs(deduped[-1]['hours'] - r['hours']) < 0.05:
            deduped[-1] = r if r['verified'] >= deduped[-1]['verified'] else deduped[-1]
            continue
        deduped.append(r)
    fire = {'id': candidate['id'], 'name': candidate['name'], 'role': role_of(candidate['id']), 'collected': True, 'verified': verified,
            'region': candidate['region'], 'country': candidate['country'], 'startUtc': start_utc, 'startBasis': start_basis, 'startSource': start_source,
            'weatherAt': [ignition['lon'], ignition['lat']] if 'lon' in ignition else candidate['effis']['near'],
            'ignition': ignition}
    if candidate['region'] == 'EU':
        fire['effis'] = candidate['effis']
        fire['officialHa'] = None
        fire['officialSource'] = None
    else:
        fire['perimeterSource'] = 'wfigs'
        fire['irwinId'] = candidate['irwinId']
        fire['officialHa'] = candidate['scarHa']
        fire['officialSource'] = 'NIFC WFIGS perimeter, poly_GISAcres'
    fire['spreadHours'] = deduped[-1]['hours']
    fire['spreadBasis'] = 'time of the last timed report used'
    fire['observations'] = [{k: r[k] for k in ('hours', 'ha', 'basis', 'verified', 'source')} for r in deduped]
    fire['fuelTypes'] = fuel_types(candidate, s, v)
    fire['fuelBasis'] = ((s.get('fuel') or {}).get('description') or '')[:200] + (f" ({(s.get('fuel') or {}).get('publisher')})" if (s.get('fuel') or {}).get('description') else '') \
        + f"; register: {candidate.get('fuelModel') or candidate.get('fuelGroup') or candidate.get('landCoverShares')}"
    fire['notes'] = (s.get('notes') or '')[:400]
    fire['research'] = f"collect/research/{candidate['id']}.json"
    return fire, None


def main():
    candidates = {c['id']: c for c in json.loads((HERE / 'candidates.json').read_text(encoding='utf-8'))['candidates']}
    catalogue = json.loads((HINDCAST / 'fires.json').read_text(encoding='utf-8'))
    manual = [f for f in catalogue['fires'] if not f.get('collected')]
    for fire in manual:
        fire.setdefault('verified', True)
    collected, admission = [], []
    for path in sorted((HERE / 'research').glob('*.json')):
        record = json.loads(path.read_text(encoding='utf-8'))
        candidate = candidates.get(record['id'])
        if not candidate:
            continue
        fire, reason = admit(candidate, record)
        if fire and candidate['region'] == 'US' and not wfigs_perimeter(candidate):
            fire, reason = None, 'WFIGS perimeter could not be downloaded'
        admission.append({'id': record['id'], 'rank': candidate['rank'], 'region': candidate['region'], 'admitted': bool(fire), 'verified': bool(fire and fire['verified']),
                          'role': fire['role'] if fire else None, 'reason': reason, 'costUsd': record.get('costUsd')})
        if fire:
            collected.append((candidate['rank'], fire))
    collected.sort(key=lambda item: item[0])
    catalogue['fires'] = manual + [fire for _, fire in collected]
    (HINDCAST / 'fires.json').write_text(json.dumps(catalogue, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    (HERE / 'admission.json').write_text(json.dumps({'note': 'Every researched candidate and the admission decision of build.py.', 'decisions': sorted(admission, key=lambda a: a['rank'])}, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    fires = [f for _, f in collected]
    print(f"researched {len(admission)}, admitted {len(fires)} ({sum(f['verified'] for f in fires)} verified; "
          f"{sum(f['role'] == 'control' and f['verified'] for f in fires)} verified control); fires.json now {len(catalogue['fires'])}")


if __name__ == '__main__':
    main()
