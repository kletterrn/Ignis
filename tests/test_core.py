import io
import json
from datetime import datetime,timezone,timedelta
from unittest.mock import Mock

import httpx
import numpy as np
import pytest
import rasterio
from pyproj import Geod
from shapely.geometry import box,mapping,Polygon

from providers.nasa_firms import parse_firms_csv,FIRMSDataError,fetch_observations
from services.geometry import measure,compare
from services.store import Store
from services.imagery import burned_outline

CSV='latitude,longitude,acq_date,acq_time,satellite,instrument,confidence,frp,daynight\n50,10,2026-10-18,0030,N21,VIIRS,n,3.1,D\n'
def boundary(geom,date='2026-10-18T00:00:00+00:00'):
    return {**measure(mapping(geom)),"acquired_at":date,"review_state":"approved","footprint_kind":"burned","coverage":mapping(box(9,49,12,52))}

def test_csv_and_utc():
    records=parse_firms_csv(CSV)
    assert records[0].detected_at.hour==0 and records[0].detected_at.minute==30
    assert records[0].detected_at.tzinfo==timezone.utc
    assert parse_firms_csv(CSV.split('\n')[0]+'\n')==[]

@pytest.mark.parametrize('text',['<html>Error</html>',CSV.replace('50,10,','nan,10,'),CSV.replace(',0030,',',2460,'),CSV.replace('50,10,','91,10,')])
def test_invalid_csv(text):
    with pytest.raises(FIRMSDataError):parse_firms_csv(text)

def test_provider_failure_redacts_key(monkeypatch):
    def fail(*args,**kwargs):raise httpx.ReadTimeout('secret URL')
    monkeypatch.setattr('providers.nasa_firms.httpx.get',fail)
    monkeypatch.setattr('providers.nasa_firms.time.sleep',lambda _:None)
    with pytest.raises(FIRMSDataError) as exc:fetch_observations('sensitive-key')
    assert 'sensitive' not in str(exc.value) and 'secret' not in str(exc.value)

def test_area_holes_independent_reference():
    geom=Polygon(box(10,50,10.02,50.02).exterior.coords,[box(10.005,50.005,10.01,50.01).exterior.coords])
    result=measure(mapping(geom))
    geod=Geod(ellps='WGS84')
    outer=abs(geod.geometry_area_perimeter(Polygon(geom.exterior))[0])
    inner=sum(abs(geod.geometry_area_perimeter(Polygon(r))[0]) for r in geom.interiors)
    reference=(outer-inner)/10000
    assert abs(result['burned_area_ha']/reference-1)<.01
    assert result['enclosed_area_ha']>result['burned_area_ha']

def test_invalid_geometry():
    with pytest.raises(ValueError):measure({'type':'Polygon','coordinates':[[[10,50],[11,51],[10,51],[11,50],[10,50]]]})
    with pytest.raises(ValueError):measure(mapping(box(0,0,1,1)))

def test_change_missing_coverage_and_symmetric_growth():
    old=boundary(box(10,50,10.01,50.01))
    new=boundary(box(9.999,49.999,10.011,50.011),'2026-10-18T01:00:00+00:00')
    result=compare(old,new)
    assert result['status']=='measured' and result['added_area_ha']>0
    assert result['dominant_sector'] is None
    new['coverage']=None
    assert compare(old,new)['status']=='insufficient_evidence'

def test_change_dates_and_contraction():
    old=boundary(box(10,50,10.01,50.01))
    new=boundary(box(10,50,10.005,50.005),'2026-10-18T01:00:00+00:00')
    assert compare(old,new)['status']=='insufficient_evidence'
    new['acquired_at']=old['acquired_at']
    assert compare(old,new)['status']=='insufficient_evidence'

def test_store_idempotence_and_outbox(tmp_path):
    store=Store(tmp_path/'state.sqlite')
    store.put('x',{'id':'a','value':1});store.put('x',{'id':'a','value':2})
    assert store.all('x')==[{'id':'a','value':2}]
    store.queue({'x':1});store.failed(1)
    assert Store(tmp_path/'state.sqlite').pending()[0]['error']
    store.delivered(1);assert not store.pending()

def raster(path,burn=False,cloud=False):
    data=np.zeros((4,20,20),dtype='float32');data[0]=.6;data[1]=.2;data[2]=4;data[3]=1
    if burn:data[0,5:15,5:15]=.2;data[1,5:15,5:15]=.6;data[2,5:15,5:15]=5
    if cloud:data[2]=9
    with rasterio.open(path,'w',driver='GTiff',width=20,height=20,count=4,dtype='float32',crs='EPSG:4326',transform=rasterio.transform.from_origin(10,50.02,.001,.001)) as dst:dst.write(data)

def test_dnBR_cloud_mask_and_outline(tmp_path):
    pre,post=tmp_path/'pre.tif',tmp_path/'post.tif';raster(pre);raster(post,True)
    result=burned_outline(pre,post)
    assert result['review_state']=='draft' and result['burned_area_ha']>0 and result['clear_coverage_fraction']==1
    raster(post,True,True)
    with pytest.raises(ValueError,match='No common clear'):burned_outline(pre,post)

@pytest.fixture
def client(tmp_path,monkeypatch):
    import app
    monkeypatch.setattr(app,'store',Store(tmp_path/'app.sqlite'))
    app.app.config.update(TESTING=True,DATA_DIR=str(tmp_path))
    return app.app.test_client()

def post(client,path,body,**kwargs):
    import app
    return client.post('/api/operator/'+path,json=body,headers={'X-Ignis-CSRF':app.CSRF,**kwargs})

def test_csrf_and_origin(client):
    assert client.post('/api/operator/incidents',json={'title':'x'}).status_code==403
    assert post(client,'incidents',{'title':'x'},Origin='https://evil.test').status_code==403
    assert client.get('/api/operator/state',headers={'Host':'evil.test'}).status_code==403

def test_review_to_public_replay(client):
    incident=post(client,'incidents',{'title':'Replay fixture','description':'Synthetic boundary'}).json
    assert client.get('/api/v1/incidents').json['incidents']==[]
    p=boundary(box(10,50,10.01,50.01))
    p.update(incident_id=incident['id'])
    saved=post(client,'perimeters',p)
    assert saved.status_code==201
    assert post(client,f"incidents/{incident['id']}/publish",{}).status_code==400
    assert post(client,f"perimeters/{saved.json['id']}/approve",{}).status_code==200
    assert post(client,f"incidents/{incident['id']}/publish",{}).status_code==200
    assert len(client.get('/api/v1/incidents').json['incidents'])==1
    assert len(client.get('/api/v1/perimeters').json['perimeters'])==1
    assert post(client,f"incidents/{incident['id']}/withdraw",{}).status_code==200
    assert client.get('/api/v1/perimeters').json['perimeters']==[]

def test_local_asset_not_public(client):
    assert client.get('/api/v1/evidence/private').status_code==404
    assert client.get('/api/operator/assets/evidence/unknown').status_code==404

def test_observation_windows(client):
    assert client.get('/api/observations?hours=5').status_code==400
    assert client.get('/api/observations?sources=nope').status_code==400
    assert client.get('/api/observations').json['observations']==[]

def feed(client,status,success_minutes,checked_minutes=None,key='VIIRS_NOAA21_NRT'):
    import app
    now=datetime.now(timezone.utc);at=lambda minutes:(now-timedelta(minutes=minutes)).isoformat()
    app.store.put('sources',{'id':key,'label':key,'status':status,'count':1,'checked_at':at(success_minutes if checked_minutes is None else checked_minutes),'last_success_at':at(success_minutes)})
    return client.get('/api/observations?sources=VIIRS_NOAA21_NRT,MODIS_NRT' if key=='MODIS_NRT' else '/api/observations').json

def test_late_collector_is_stale_with_data_but_failed_provider_is_unavailable(client):
    import app
    now=datetime.now(timezone.utc)
    app.store.put('observations',{'id':'old','dataset':'VIIRS_NOAA21_NRT','acquired_at':(now-timedelta(hours=12)).isoformat(),'latitude':50,'longitude':10})
    # The collector last succeeded eleven hours ago: old data, still data.
    data=feed(client,'connected',660)
    assert data['status']=='stale' and data['sources'][0]['status']=='stale'
    assert [x['id'] for x in data['observations']]==['old']
    assert data['last_success_at']==data['sources'][0]['last_success_at'] and data['stale_after_minutes']==45
    assert datetime.fromisoformat(data['generated_at'])-datetime.fromisoformat(data['last_success_at'])>timedelta(hours=10)
    # The provider failed on the last attempt: unavailable, whatever the age of the last success.
    for success,checked in ((660,2),(20,2)):
        data=feed(client,'unavailable',success,checked)
        assert data['status']=='unavailable' and data['sources'][0]['status']=='unavailable'
        assert [x['id'] for x in data['observations']]==['old']
    # The threshold stays at 45 minutes.
    assert feed(client,'connected',44)['status']=='connected'
    assert feed(client,'connected',46)['status']=='stale'
    # One stale and one failed source is still stale overall; one fresh source makes it partial.
    assert feed(client,'unavailable',660,2,'MODIS_NRT')['status']=='stale'
    assert feed(client,'connected',1,key='MODIS_NRT')['status']=='partial'

def test_scheduled_collection_rounds_are_bounded_and_yield_to_a_recent_run(tmp_path,monkeypatch):
    from scripts import collect as job
    monkeypatch.chdir(tmp_path);monkeypatch.setattr(job,'load_dotenv',lambda:None)
    for name in ('IGNIS_SITE_URL','COLLECT_ROUNDS','COLLECT_PAUSE_SECONDS','COLLECT_MIN_INTERVAL_SECONDS'):monkeypatch.delenv(name,raising=False)
    calls,sleeps,published=[],[],{'status':'synced'}
    monkeypatch.setattr(job,'collect',lambda *a,**k:calls.append(1) or {'observations':[],'sources':[],'weather':[]})
    monkeypatch.setattr(job,'flush_outbox',lambda *a,**k:published)
    monkeypatch.setattr(job.time,'sleep',sleeps.append)
    job.main();assert len(calls)==1 and not sleeps
    # A misconfigured round count cannot turn the job into a loop.
    monkeypatch.setenv('COLLECT_ROUNDS','99');monkeypatch.setenv('COLLECT_PAUSE_SECONDS','99999')
    calls.clear();job.main();assert len(calls)==job.MAX_ROUNDS==4 and sleeps==[job.MAX_PAUSE_SECONDS]*3
    # A run that starts right after another one published does not collect again.
    health=Mock();health.raise_for_status.return_value=health
    at=lambda minutes:(datetime.now(timezone.utc)-timedelta(minutes=minutes)).isoformat().replace('+00:00','Z')
    health.json.return_value={'sources':[{'id':'VIIRS_NOAA21_NRT','checked_at':at(2)},{'id':'weather_north','checked_at':at(0)}],'perimeters':[]}
    monkeypatch.setattr(job.httpx,'get',lambda *a,**k:health)
    monkeypatch.setenv('IGNIS_SITE_URL','https://example.test');monkeypatch.setenv('COLLECT_MIN_INTERVAL_SECONDS','600')
    calls.clear();sleeps.clear();job.main();assert not calls and not sleeps
    health.json.return_value={'sources':[{'id':'VIIRS_NOAA21_NRT','checked_at':at(20)}],'perimeters':[]}
    job.main();assert len(calls)==4
    # The run log names how many sources of each provider answered, and nothing else.
    assert job.provider_summary([{'id':'VIIRS_NOAA21_NRT','status':'connected'},{'id':'MODIS_NRT','status':'unavailable'},{'id':'industrial_context','status':'unavailable'},{'id':'weather_north','status':'connected'}])=='satellite 1/2, industrial_context 0/1, weather 1/1'
    # A final round that is not published still fails the run.
    published['status']='pending'
    with pytest.raises(SystemExit):job.main()

def test_repeated_and_overlapping_collections_keep_one_record_per_observation(tmp_path,monkeypatch):
    from services import collector
    monkeypatch.setattr(collector,'fetch_observations',lambda key,source,area,days:parse_firms_csv(CSV) if source=='VIIRS_NOAA21_NRT' else [])
    monkeypatch.setattr(collector,'annotate_industry',lambda records:{'status':'connected'})
    monkeypatch.setattr(collector,'fetch_weather',lambda lat,lon,key:{'id':key})
    # Two runs with separate local stores, as two overlapping GitHub runs have, and one run that repeats.
    first,second=Store(tmp_path/'a.sqlite'),Store(tmp_path/'b.sqlite')
    payloads=[collector.collect(first,'key'),collector.collect(second,'key'),collector.collect(first,'key')]
    ids=[[x['id'] for x in p['observations']] for p in payloads]
    assert ids[0]==ids[1]==ids[2] and len(ids[0])==1 and len(ids[0][0])==32
    assert len(first.all('observations'))==1
    # The cloud API stores by (kind, id) with ON CONFLICT DO UPDATE, so the same id overwrites.
    route=open('site/lib/api.ts',encoding='utf-8').read()
    assert 'ON CONFLICT(kind,id) DO UPDATE' in route
    # One collection asks FIRMS once per satellite source: four area requests.
    asked=[]
    monkeypatch.setattr(collector,'fetch_observations',lambda key,source,area,days:asked.append((source,days)) or [])
    collector.collect(first,'key');assert len(asked)==4 and {d for _,d in asked}=={2}

def test_collection_chain_starts_exactly_one_successor():
    from scripts import chain
    env={'GITHUB_REPOSITORY':'owner/repo','GITHUB_TOKEN':'secret-token','GITHUB_REF_NAME':'main','GITHUB_RUN_ID':'7'}
    calls=[]
    def api(runs,fail=0):
        state={'fail':fail}
        def request(method,url,**kwargs):
            calls.append((method,url,kwargs))
            if state['fail']:
                state['fail']-=1;raise httpx.ConnectError('down')
            response=Mock();response.raise_for_status.return_value=response;response.json.return_value={'workflow_runs':runs};return response
        return request
    done=[{'id':5,'status':'completed'},{'id':7,'status':'in_progress'}]
    # Nothing else on its way: start one successor on the same ref, marked as chained.
    assert chain.ensure_successor(env,api(done))=='started'
    assert [c[0] for c in calls]==['GET','POST'] and calls[1][1].endswith('/repos/owner/repo/actions/workflows/collect.yml/dispatches')
    assert calls[1][2]['json']=={'ref':'main','inputs':{'chained':'true'}}
    # Another run is queued, waiting on the timer or running: do not start a second chain.
    for status in ('queued','waiting','pending','requested','in_progress'):
        calls.clear();assert chain.ensure_successor(env,api(done+[{'id':8,'status':status}]))=='exists'
        assert [c[0] for c in calls]==['GET']
    assert chain.successor_exists(done,'7') is False and chain.successor_exists(done,'6') is True
    # The owner's off switch and a missing token start nothing and call nothing.
    calls.clear()
    assert chain.ensure_successor({**env,'COLLECT_CHAIN':'off'},api(done))=='disabled'
    assert chain.ensure_successor({**env,'GITHUB_TOKEN':''},api(done))=='configuration_missing' and not calls
    # A chained run that did not wait for the timer starts nothing, so a missing timer cannot make the chain spin.
    at=lambda minutes:(datetime.now(timezone.utc)-timedelta(minutes=minutes)).isoformat().replace('+00:00','Z')
    own=lambda minutes:[{'id':5,'status':'completed'},{'id':7,'status':'in_progress','created_at':at(minutes)}]
    calls.clear()
    assert chain.ensure_successor({**env,'COLLECT_CHAINED':'true'},api(own(1)))=='timer_missing' and [c[0] for c in calls]==['GET']
    assert chain.ensure_successor({**env,'COLLECT_CHAINED':'true'},api(own(15)))=='started'
    # Scheduled and manual runs start at once and may always start the chain.
    assert chain.ensure_successor({**env,'COLLECT_CHAINED':'false'},api(own(1)))=='started'
    assert chain.ensure_successor(env,api(own(1)))=='started'
    # A short outage is retried; a lasting one is reported and ends after three attempts.
    pauses=[]
    assert chain.ensure_successor(env,api(done,fail=1),pauses.append)=='started' and pauses==[5]
    calls.clear();pauses.clear()
    assert chain.ensure_successor(env,api(done,fail=9),pauses.append)=='failed' and len(calls)==3 and pauses==[5,10]

def test_collection_chain_reports_without_the_token(monkeypatch,capsys):
    from scripts import chain
    monkeypatch.setattr(chain,'ensure_successor',lambda:'started')
    chain.main();assert capsys.readouterr().out=='Next collection: started\n'
    for status in ('failed','timer_missing','configuration_missing'):
        monkeypatch.setattr(chain,'ensure_successor',lambda:status)
        with pytest.raises(SystemExit):chain.main()

def test_collect_workflow_keeps_watchdog_single_group_and_bounded_rounds():
    text=open('.github/workflows/collect.yml',encoding='utf-8').read()
    assert "cron: '7,22,37,52 * * * *'" in text and 'group: ignis-collector' in text and 'cancel-in-progress: false' in text
    assert "inputs.chained && 'collector-takt' || ''" in text and 'deployment: false' in text
    assert 'actions: write' in text and 'contents: read' in text
    assert "if: ${{ !cancelled() }}" in text and 'python -m scripts.chain' in text and 'COLLECT_CHAINED: ${{ inputs.chained }}' in text
    assert "vars.IGNIS_COLLECT_CHAIN == 'off' && (vars.IGNIS_COLLECT_ROUNDS || '3') || '1'" in text

def test_outbox_network_recovery(tmp_path,monkeypatch):
    from services.collector import flush_outbox
    store=Store(tmp_path/'outbox.sqlite');store.queue({'incidents':[],'perimeters':[]})
    monkeypatch.setenv('IGNIS_SITE_URL','https://example.test');monkeypatch.setenv('IGNIS_OPERATOR_TOKEN','test-token')
    calls=[]
    def fail(*args,**kwargs):calls.append(1);raise httpx.ReadTimeout('private URL')
    monkeypatch.setattr('services.collector.httpx.post',fail);monkeypatch.setattr('services.collector.time.sleep',lambda _:None)
    assert flush_outbox(store)['pending']==1 and len(calls)==3
    response=Mock();response.raise_for_status.return_value=None
    monkeypatch.setattr('services.collector.httpx.post',lambda *a,**k:response)
    assert flush_outbox(store)['status']=='synced' and not store.pending()

def test_invalid_upload_and_private_remote_access(client):
    import app
    response=client.post('/api/operator/upload',data={'file':(io.BytesIO(b'evil'),'data.exe')},headers={'X-Ignis-CSRF':app.CSRF},content_type='multipart/form-data')
    assert response.status_code==400
    assert client.get('/api/operator/state',environ_overrides={'REMOTE_ADDR':'192.0.2.3'}).status_code==403

def test_interrupted_camera_job_is_resumable(tmp_path):
    pytest.importorskip('cv2')
    from services.camera import CameraWorker
    store=Store(tmp_path/'camera.sqlite')
    store.put('jobs',{'id':'interrupted','status':'running','source':'local.mp4','frames':10,'seconds':10,'kind':'video'})
    CameraWorker(store,tmp_path/'evidence')
    assert store.get('jobs','interrupted')['status']=='interrupted'

def test_camera_temporal_confirmation(tmp_path):
    pytest.importorskip('cv2')
    from PIL import Image
    from services.camera import CameraWorker
    root=tmp_path/'frames';root.mkdir()
    for i in range(6):Image.new('RGB',(48,32)).save(root/f'{i}.jpg')
    store=Store(tmp_path/'camera.sqlite');worker=CameraWorker(store,tmp_path/'evidence')
    class DeterministicClassifier:
        device='test'
        name='test detector'
        def detect(self,image):return [{'score':.9,'box':[.1,.1,.3,.3]}]
    worker.classifier=DeterministicClassifier()
    key=worker.start(str(root),'sequence');worker.thread.join(timeout=10)
    assert store.get('jobs',key)['status']=='completed'
    assert store.get('jobs',key)['frames']==6
    assert len(store.all('evidence'))==1

def test_high_resolution_local_signal_survives_downsampling():
    torch=pytest.importorskip('torch')
    pytest.importorskip('cv2')
    from torchvision.transforms import ToTensor
    from PIL import Image
    from services.camera import Classifier
    model=Classifier.__new__(Classifier)
    model.torch=torch;model.device='cpu';model.to_tensor=ToTensor();model.normalize=lambda x:x
    model.model=lambda batch:4*(batch.mean(dim=(1,2,3))-.5)
    image=Image.new('RGB',(768,512),'black');image.paste('white',(0,0,384,256))
    assert model.score(image)>.8
    assert model.score(Image.new('RGB',(384,256),'black'))<.2
