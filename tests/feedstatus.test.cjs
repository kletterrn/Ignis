const {test}=require('node:test');
const assert=require('node:assert/strict');
const feed=require('../static/feedstatus.js');
const now=Date.parse('2026-12-01T11:00:00Z'),iso=minutes=>new Date(now-minutes*60000).toISOString();
const source=(status,success,checked=success)=>({id:'VIIRS_NOAA21_NRT',status,count:9,checked_at:iso(checked),last_success_at:success===null?null:iso(success)});

test('a late collector shows old data as stale with its age, also behind the older API that calls it unavailable',()=>{
  for(const data of [{status:'unavailable',sources:[source('stale',660)]},{status:'stale',generated_at:iso(0),sources:[source('stale',660)]}]){
    const summary=feed.summarizeFeed(data,now),age=feed.feedAge(summary,now);
    assert.equal(summary.status,'stale');assert.equal(age,'vor 11 Std.');
    assert.equal(feed.showsData(summary.status,0),true);
    assert.equal(feed.connectionLabel(summary.status),'Satellitendaten veraltet');
    const message=feed.statusMessage(summary.status,age,'');
    assert.match(message,/vor 11 Std\./);assert.match(message,/nicht aktuell/);assert.doesNotMatch(message,/nicht (verfügbar|erreichbar)|erfolgreich geladen/);
    assert.equal(feed.sourceLabel(summary.sources[0],now),'Veraltet · Abruf vor 11 Std.');
  }
});

test('a provider whose last attempt failed reads as unavailable, never as stale',()=>{
  for(const failed of [source('unavailable',660,2),source('stale',660,2),source('unavailable',20,2),source('unavailable',null,2)]){
    const summary=feed.summarizeFeed({status:'unavailable',sources:[failed]},now);
    assert.equal(summary.status,'unavailable');
    assert.equal(feed.connectionLabel(summary.status),'Satellitendaten nicht verfügbar');
    assert.equal(feed.sourceLabel(summary.sources[0],now),'Nicht verfügbar');
    assert.match(feed.statusMessage(summary.status,feed.feedAge(summary,now),''),/nicht erreichbar/);
  }
  const summary=feed.summarizeFeed({sources:[source('unavailable',660,2)]},now);
  assert.match(feed.statusMessage('unavailable',feed.feedAge(summary,now),''),/Zuletzt vor 11 Std\. erfolgreich abgerufen\. /);
  assert.equal(feed.feedAge(feed.summarizeFeed({sources:[source('unavailable',null,2)]},now),now),'');
  // Listed observations and counters never contradict each other; without observations there is nothing to count.
  assert.equal(feed.showsData('unavailable',9),true);assert.equal(feed.showsData('unavailable',0),false);
  assert.equal(feed.showsData('configuration_missing',0),false);assert.equal(feed.showsData('loading',0),false);
});

test('fresh, partial, mixed and unconfigured feeds keep their meaning',()=>{
  const status=sources=>feed.summarizeFeed({sources},now).status;
  assert.equal(status([source('connected',5)]),'connected');
  assert.equal(status([source('connected',5),source('stale',660)]),'partial');
  assert.equal(status([source('stale',660),source('unavailable',660,2)]),'stale');
  assert.equal(status([{id:'MODIS_NRT',status:'configuration_missing',count:0}]),'configuration_missing');
  assert.equal(feed.sourceLabel(feed.summarizeFeed({sources:[source('connected',5)]},now).sources[0],now),'9 Hinweise');
  assert.equal(feed.connectionLabel('connected'),'NASA FIRMS verbunden');
  assert.equal(feed.statusMessage('unknown','','Fallback'),'Fallback');
});

test('ages are plain German and the server clock outranks a wrong device clock',()=>{
  const minute=60000;
  assert.equal(feed.ageText(30000),'vor weniger als 1 Min.');
  assert.equal(feed.ageText(50*minute),'vor 50 Min.');
  assert.equal(feed.ageText(119*minute),'vor 119 Min.');
  assert.equal(feed.ageText(120*minute),'vor 2 Std.');
  assert.equal(feed.ageText(47*60*minute),'vor 47 Std.');
  assert.equal(feed.ageText(72*60*minute),'vor 3 Tagen');
  assert.equal(feed.ageText(-5*minute),'vor weniger als 1 Min.');
  const device=now+3*3600000,summary=feed.summarizeFeed({generated_at:iso(0),sources:[source('stale',660)]},device);
  assert.equal(feed.feedAge(summary,device),'vor 11 Std.');
});

test('the cloud API marks old successes stale and keeps failed providers unavailable',async()=>{
  const {sourceStatus,feedStatus,STALE_AFTER_MINUTES}=await import('../site/lib/validation.ts');
  assert.equal(STALE_AFTER_MINUTES,45);
  const states=(...sources)=>sources.map(s=>sourceStatus(s,now));
  assert.equal(sourceStatus(source('connected',44),now).status,'connected');
  assert.equal(sourceStatus(source('connected',46),now).status,'stale');
  assert.equal(sourceStatus(source('unavailable',660,2),now).status,'unavailable');
  assert.equal(feedStatus(states(source('connected',660))),'stale');
  assert.equal(feedStatus(states(source('unavailable',660,2))),'unavailable');
  assert.equal(feedStatus(states(source('connected',660),source('unavailable',660,2))),'stale');
  assert.equal(feedStatus(states(source('connected',5),source('connected',660))),'partial');
  assert.equal(feedStatus(states(source('connected',5))),'connected');
  assert.equal(feedStatus([{status:'configuration_missing'}]),'configuration_missing');
});
