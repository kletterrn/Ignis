import json
import time

import httpx
import pytest

from providers.industrial import annotate_industry
from providers.nasa_firms import parse_firms_csv,FIRMSDataError
from services.observations import serialize_observation


def test_firms_preserves_pixel_dimensions_and_optional_static_type():
    text='latitude,longitude,acq_date,acq_time,satellite,instrument,confidence,frp,daynight,scan,track,type\n50,10,2026-10-18,1200,N21,VIIRS,n,4,D,0.4,0.6,2\n'
    record=serialize_observation(parse_firms_csv(text)[0])
    assert (record['scan_km'],record['track_km'],record['thermal_type'])==(.4,.6,2)
    with pytest.raises(FIRMSDataError):parse_firms_csv(text.replace('0.4,0.6','nan,0.6'))


def test_industry_context_preserves_raw_observations_and_reports_outages(monkeypatch,tmp_path):
    cache=tmp_path/'context.json';cache.write_text(json.dumps({'de':{'schema':2,'time':time.time(),'facilities':[{'name':'Reference steel works','latitude':50,'longitude':10,'identifier':'reference'}]},'eea':{'schema':2,'time':time.time(),'facilities':[]}}))
    records=[{'latitude':50,'longitude':10.001},{'latitude':50,'longitude':10.03},{'latitude':50,'longitude':10.03,'thermal_type':2}]
    result=annotate_industry(records,cache)
    assert result=={'status':'connected','count':2}
    assert len(records)==3 and records[0]['context_kind']=='industrial' and 60<records[0]['context_distance_m']<80
    assert records[1]['context_kind']=='unknown' and records[2]['context_kind']=='static_source'
    def fail():raise httpx.ReadTimeout('unavailable')
    monkeypatch.setattr('providers.industrial.fetch_facilities',fail)
    monkeypatch.setattr('providers.industrial.fetch_border_facilities',fail)
    fresh=[{'latitude':50,'longitude':10}]
    assert annotate_industry(fresh,tmp_path/'missing.json')['status']=='unavailable'
    assert fresh[0]['context_kind']=='unknown' and fresh[0]['context_checked_at'] is None
    cache.write_text(json.dumps({'time':1,'facilities':[{'name':'Old reference','latitude':50,'longitude':10,'identifier':'old'}]}))
    calls=[]
    def fail_counted():calls.append(1);raise httpx.ReadTimeout('unavailable')
    monkeypatch.setattr('providers.industrial.fetch_facilities',fail_counted)
    monkeypatch.setattr('providers.industrial.fetch_border_facilities',fail_counted)
    assert annotate_industry(fresh,cache)['status']=='unavailable'
    # The old facilities survive a failed refresh, and the failed attempt is remembered.
    kept=json.loads(cache.read_text())
    assert fresh[0]['context_kind']=='industrial' and kept['de']['facilities'][0]['identifier']=='old' and kept['de']['time']==1 and len(calls)==2
    # The next collections do not ask the failing registries again until the retry interval has passed.
    assert annotate_industry(fresh,cache)['status']=='unavailable' and fresh[0]['context_kind']=='industrial' and len(calls)==2
    from providers import industrial
    waited=json.loads(cache.read_text())
    for entry in waited.values():entry['attempt']-=industrial.RETRY_SECONDS+1
    cache.write_text(json.dumps(waited))
    monkeypatch.setattr('providers.industrial.fetch_facilities',lambda:[{'name':'New reference','latitude':50,'longitude':10,'identifier':'new'}])
    monkeypatch.setattr('providers.industrial.fetch_border_facilities',lambda:[{'name':'Border reference','latitude':47.5,'longitude':9,'identifier':'border'}])
    assert annotate_industry(fresh,cache)['status']=='connected' and 'New reference' in fresh[0]['context_name']
