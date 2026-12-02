"""Hourly wind from DWD 10-minute station data (mean wind FF_10/DD_10, gust FX_10), centred on the hour.
Usage: python -I dwd_hourly.py <wind.zip> <extreme.zip> <from YYYYMMDDHH> <to YYYYMMDDHH> <out.json>"""
import io, json, math, sys, zipfile
from datetime import datetime, timedelta, timezone

def rows(path):
    z = zipfile.ZipFile(path)
    name = [n for n in z.namelist() if n.startswith('produkt')][0]
    lines = z.read(name).decode('latin1').splitlines()
    header = [h.strip() for h in lines[0].split(';')]
    for line in lines[1:]:
        cells = [c.strip() for c in line.split(';')]
        yield dict(zip(header, cells))

wind_zip, extreme_zip, start, end, out = sys.argv[1:6]
lo = datetime.strptime(start, '%Y%m%d%H').replace(tzinfo=timezone.utc)
hi = datetime.strptime(end, '%Y%m%d%H').replace(tzinfo=timezone.utc)
buckets = {}
def bucket(stamp):
    t = datetime.strptime(stamp, '%Y%m%d%H%M').replace(tzinfo=timezone.utc)
    # The 10-minute value stamped t covers (t-10min, t]; its centre is t-5min. Assign to the nearest hour.
    centre = t - timedelta(minutes=5)
    hour = (centre + timedelta(minutes=30)).replace(minute=0, second=0, microsecond=0)
    return hour if lo <= hour <= hi else None
for row in rows(wind_zip):
    hour = bucket(row['MESS_DATUM'])
    if not hour: continue
    ff, dd = float(row['FF_10']), float(row['DD_10'])
    if ff < 0 or dd < 0: continue
    b = buckets.setdefault(hour, {'u': 0, 'v': 0, 'ff': [], 'fx': []})
    b['ff'].append(ff); b['u'] += ff * math.sin(math.radians(dd)); b['v'] += ff * math.cos(math.radians(dd))
for row in rows(extreme_zip):
    hour = bucket(row['MESS_DATUM'])
    if not hour or hour not in buckets: continue
    fx = float(row['FX_10'])
    if fx >= 0: buckets[hour]['fx'].append(fx)
series = []
for hour in sorted(buckets):
    b = buckets[hour]
    if len(b['ff']) < 4: continue
    series.append({'time': hour.strftime('%Y-%m-%dT%H:00Z'), 'windKmh': round(sum(b['ff']) / len(b['ff']) * 3.6, 1),
                   'windFromDeg': round(math.degrees(math.atan2(b['u'], b['v'])) % 360), 'gustKmh': round(max(b['fx']) * 3.6, 1) if b['fx'] else None})
json.dump({'source': 'Deutscher Wetterdienst, Climate Data Center, 10-minute station observations (wind, extreme wind), CC BY 4.0 (Datenbasis: Deutscher Wetterdienst)', 'series': series}, open(out, 'w'), indent=0)
print(len(series), 'hours')
