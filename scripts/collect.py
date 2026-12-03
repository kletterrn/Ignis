"""Run locally or in Actions; credentials never appear in output.

GitHub starts scheduled runs far less often than the cron line asks for, so one run may
collect a few times with pauses. The repetition is bounded: it is never a permanent loop.
"""
import os
import time
import httpx
from datetime import datetime, timezone
from pathlib import Path
from dotenv import load_dotenv
from providers.nasa_firms import SATELLITE_SOURCES
from services.collector import collect, flush_outbox
from services.store import Store

MAX_ROUNDS = 4
MAX_PAUSE_SECONDS = 1200

def setting(name, default, low, high):
    try:
        return min(max(int(os.getenv(name, default)), low), high)
    except ValueError:
        return default

def seconds_since_last_check(sources, now=None):
    """Age of the newest satellite collection attempt already published, or None."""
    now = now or datetime.now(timezone.utc)
    times = []
    for source in sources:
        try:
            if source.get("id") in SATELLITE_SOURCES:
                times.append(datetime.fromisoformat(source["checked_at"].replace("Z", "+00:00")))
        except (KeyError, ValueError, AttributeError, TypeError):
            continue
    return (now - max(times)).total_seconds() if times else None

def provider_summary(sources):
    """Connected sources per provider group for the run log, for example 'satellite 4/4, weather 0/5'."""
    groups = {}
    for source in sources:
        name = str(source.get("id", ""))
        group = "satellite" if name in SATELLITE_SOURCES else "weather" if name.startswith("weather_") else name
        good, total = groups.get(group, (0, 0))
        groups[group] = (good + (source.get("status") == "connected"), total + 1)
    return ", ".join(f"{group} {good}/{total}" for group, (good, total) in groups.items())

def collect_once(store, min_interval=0):
    """One collection and publication. Returns 'skipped' when another run published moments ago."""
    points={}
    url=os.getenv('IGNIS_SITE_URL','').rstrip('/')
    if url.startswith('https://'):
        try:
            previous=httpx.get(url+'/api/v1/health',timeout=25).raise_for_status().json()
            age=seconds_since_last_check(previous['sources'])
            if min_interval and age is not None and 0 <= age < min_interval:
                return 'skipped'
            for source in previous['sources']:store.put('sources',source)
            data=httpx.get(url+'/api/v1/perimeters',timeout=25).raise_for_status().json()
            for p in sorted(data['perimeters'],key=lambda x:x['acquired_at']):
                coordinates=p['geometry']['coordinates'][0] if p['geometry']['type']=='Polygon' else p['geometry']['coordinates'][0][0]
                points['incident_'+p['incident_id']]=((min(c[1] for c in coordinates)+max(c[1] for c in coordinates))/2,(min(c[0] for c in coordinates)+max(c[0] for c in coordinates))/2)
                if len(points)>=20:break
        except (httpx.HTTPError,ValueError,KeyError):pass
    started = time.monotonic()
    payload = collect(store, os.getenv("FIRMS_MAP_KEY", ""), os.getenv("FIRMS_AREA", "5.8,47.2,15.1,55.1"),points)
    print(f"Providers after {time.monotonic() - started:.0f} s: {provider_summary(payload['sources'])}", flush=True)
    observations = payload.pop("observations")
    for start in range(0, max(1, len(observations)), 250):
        store.queue({**payload, "observations": observations[start:start + 250]})
    result = flush_outbox(store, os.getenv("IGNIS_COLLECTOR_TOKEN", ""))
    print(f"Collection: {len(observations)} observations; publication: {result['status']}", flush=True)
    return result["status"]

def main():
    load_dotenv()
    store = Store(Path("data/collector.sqlite"))
    rounds = setting("COLLECT_ROUNDS", 1, 1, MAX_ROUNDS)
    pause = setting("COLLECT_PAUSE_SECONDS", 900, 0, MAX_PAUSE_SECONDS)
    min_interval = setting("COLLECT_MIN_INTERVAL_SECONDS", 0, 0, 3600)
    status = None
    for index in range(rounds):
        if index:
            time.sleep(pause)
        # Only the first round yields to a recent run; a run that started collecting finishes its rounds.
        status = collect_once(store, min_interval if index == 0 else 0)
        if status == "skipped":
            print("Collection skipped: another run published within the minimum interval", flush=True)
            return
    if status != "synced":
        raise SystemExit(1)

if __name__ == "__main__":
    main()
