const {test}=require('node:test');
const assert=require('node:assert/strict');
const scenarios=require('../static/scenarios.js');

test('DWD warnings are read with their warned gust, and raise gusts of the unfavourable weather in warned hours only',()=>{
  const features=[
    {properties:{EVENT:'SCHWERES GEWITTER mit ORKANBÖEN',HEADLINE:'Amtliche UNWETTERWARNUNG vor SCHWEREM GEWITTER',SEVERITY:'Severe',EC_GROUP:'THUNDERSTORM;WIND',ONSET:'2022-07-25T15:00:00Z',EXPIRES:'2022-07-25T18:00:00Z',PARAMETERNAME:'Niederschlag;gust speed',PARAMETERVALUE:'25-40 [mm];85-105 [km/h]'}},
    {properties:{EVENT:'FROST',HEADLINE:'Amtliche WARNUNG vor FROST',SEVERITY:'Minor',EC_GROUP:'FROST',ONSET:'2022-07-25T00:00:00Z',EXPIRES:'2022-07-25T06:00:00Z',PARAMETERNAME:'minimum temperature',PARAMETERVALUE:'~-3 [°C]'}},
    {properties:{EVENT:'',HEADLINE:'',ONSET:'x'}}
  ];
  const warnings=scenarios.readWarnings(features);
  assert.equal(warnings.length,2);
  assert.equal(warnings[0].gustKmh,85);assert.equal(warnings[1].gustKmh,null);
  assert.equal(warnings[0].onsetMs,Date.parse('2022-07-25T15:00:00Z'));
  const start=Date.parse('2022-07-25T12:00:00Z'),series=Array.from({length:10},(_,k)=>({time:start+k*3600000,wind:15,gust:30,windFrom:200,temp:30,humidity:35,rain:0}));
  const warned=scenarios.warnedSeries(series,warnings);
  assert.deepEqual(warned.map(sample=>sample.gust),[30,30,30,85,85,85,85,30,30,30]);
  assert.ok(warned[3].warned&&!warned[0].warned);
  assert.equal(scenarios.warnedSeries(series,[warnings[1]]),series,'a warning without gusts changes nothing');
  // The base scenario does not use gusts; the unfavourable one blows harder in the warned hours.
  const base=scenarios.scenarioHours(warned,start,6,scenarios.BASE),worst=scenarios.scenarioHours(warned,start,6,scenarios.WORST),plain=scenarios.scenarioHours(series,start,6,scenarios.WORST);
  assert.ok(base.every(hour=>hour.wind===15));
  assert.ok(worst[4].wind>plain[4].wind&&worst[0].wind===plain[0].wind);
});

test('the system status lists every source with its state and age, and summarises failures',()=>{
  const health=require('../static/health.js'),now=Date.parse('2026-12-02T12:00:00Z');
  const state={online:true,feedsError:false,services:{weather:{ok:true,time:now-5*60000,detail:''},forest:{ok:false,time:now-60000,detail:''}},
    feeds:[{id:'VIIRS_NOAA21_NRT',label:'NOAA-21 · VIIRS',status:'stale',last_success_at:'2026-12-02T00:00:00Z'},{id:'industrial_context',status:'stale',last_success_at:'2026-11-23T11:13:27Z'}]};
  const lines=health.lines(now,state);
  assert.equal(lines[0].label,'Internetverbindung');assert.equal(lines[0].ok,true);
  assert.ok(lines.some(line=>line.label==='NOAA-21 · VIIRS'&&line.ok===false&&/veraltet · letzter Erfolg vor 12 Std\./.test(line.text)));
  assert.ok(lines.some(line=>line.label.startsWith('Industrieabgleich')&&/vor 9 Tagen/.test(line.text)));
  assert.ok(lines.some(line=>line.label.startsWith('Wetterprognose')&&line.ok===true&&/vor 5 Min\./.test(line.text)));
  assert.ok(lines.some(line=>line.label.startsWith('Höhenmodell')&&line.ok===null&&/noch nicht genutzt/.test(line.text)));
  assert.equal(health.lines(now,{...state,online:false})[0].ok,false);
});

test('the status summary groups collected sources and failed browser services',()=>{
  const health=require('../static/health.js'),now=Date.parse('2026-12-02T12:00:00Z');
  const feeds=[{id:'VIIRS_NOAA21_NRT',status:'stale',last_success_at:'2026-12-02T00:00:00Z'},{id:'industrial_context',status:'stale',last_success_at:'2026-11-23T12:00:00Z'},{id:'weather_north',status:'connected',last_success_at:'2026-12-02T11:50:00Z'}];
  const text=health.summary([],now,{online:true,feedsError:false,feeds,services:{forest:{ok:false,time:now}}});
  assert.equal(text,'Systemstatus: 2 von 3 gesammelten Quellen nicht aktuell, ältester Erfolg vor 9 Tagen · nicht erreichbar: Waldart');
  assert.equal(health.summary([],now,{online:true,feedsError:false,feeds:[feeds[2]],services:{}}),'Systemstatus: alle genutzten Quellen aktuell und erreichbar');
  assert.match(health.summary([],now,{online:false,feeds:[],services:{}}),/Keine Internetverbindung/);
});
