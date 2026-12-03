const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const passes=require('../static/passes.js');
const verification=require('../static/verification.js');
const fixture=require(path.join(__dirname,'fixtures','passes.json'));

test('orbits from the published elements behave like the sun-synchronous satellites they describe',()=>{
  const orbit=passes.elements(fixture.omm[43013]),period=2*Math.PI/orbit.mRate/60;
  assert.ok(Math.abs(period-101.4)<.5,`period ${period} min`);
  // Sun-synchronous: the orbit plane turns about 0.9856° a day eastwards.
  assert.ok(Math.abs(orbit.raanRate*86400/(Math.PI/180)-.9856)<.02,`node drift ${orbit.raanRate*86400*180/Math.PI}°/day`);
  const at=passes.position(orbit,orbit.epoch);
  assert.ok(at.altitudeKm>800&&at.altitudeKm<860,`altitude ${at.altitudeKm}`);
  let highest=0;for(let t=0;t<6100000;t+=30000)highest=Math.max(highest,Math.abs(passes.position(orbit,orbit.epoch+t).lat));
  assert.ok(Math.abs(highest-(180-98.74))<.5,`highest latitude ${highest}`);
  assert.throws(()=>passes.elements({EPOCH:'x',MEAN_MOTION:0}));
});

test('every real detection in the fixture lies in a predicted pass, within three minutes of its scan time',()=>{
  let worst=0;
  for(const item of fixture.detections){
    const satellite=passes.SATELLITES.find(entry=>entry.id===item.norad),time=Date.parse(item.time);
    const found=passes.passes(passes.elements(fixture.omm[item.norad]),satellite,item.lat,item.lon,time-3*3600000,time+3*3600000);
    assert.ok(found.length,`no pass for ${JSON.stringify(item)}`);
    // FIRMS truncates the scan time to the minute: compare with the middle of that minute.
    const gap=Math.min(...found.map(pass=>Math.abs(pass.time-(time+30000))))/60000;worst=Math.max(worst,gap);
    assert.ok(gap<=3,`${satellite.name} ${item.time}: ${gap.toFixed(1)} min`);
  }
  assert.ok(fixture.detections.length>=50&&worst>0);
});

test('a schedule lists the last and next scans, VIIRS around 01:30 and 13:30 local solar time',()=>{
  const records=fixture.omm,lat=52.4,lon=13.1,now=Date.parse('2026-12-02T12:00:00Z');
  const {past,future}=passes.schedule(records,lat,lon,now,24,24);
  assert.ok(past.length>=8&&future.length>=8&&past.every(pass=>pass.time<=now)&&future.every(pass=>pass.time>now));
  for(const pass of [...past,...future].filter(pass=>pass.sensor==='VIIRS')){
    const solar=((new Date(pass.time).getUTCHours()+new Date(pass.time).getUTCMinutes()/60+lon/15)%24+24)%24;
    assert.ok((solar>10.5&&solar<16.5)||solar>22.5||solar<4.5,`VIIRS pass at ${solar.toFixed(2)} h solar time`);
    assert.equal(pass.night,solar>17||solar<7,'night passes are the 01:30 ones in December');
  }
  assert.ok([...past,...future].every(pass=>pass.offNadirKm<=1520));
});

test('trust states describe repetition and later scans without a hint, and never confirm a fire',()=>{
  const at=(hours,extra={})=>({latitude:52.4,longitude:13.1,satellite:'N21',dataset:'VIIRS_NOAA21_NRT',confidence:'n',frp:5,detected_at:new Date(Date.parse('2026-07-01T00:00:00Z')+hours*3600000).toISOString().replace('T',' ').slice(0,16)+' UTC',...extra});
  const single=at(1),observations=verification.assessObservations([single]);
  const plain=verification.trustState(observations[0],observations);
  assert.equal(plain.code,'single');assert.match(plain.label,/nicht bestätigt/);
  const pass=(hours,cloud,feed='VIIRS_NOAA21_NRT')=>({time:Date.parse('2026-07-01T00:00:00Z')+hours*3600000,satellite:'NOAA-21',feed,edge:false,cloud});
  const clear=verification.trustState(observations[0],observations,[pass(13,20)]);
  assert.equal(clear.code,'single-not-seen-again');assert.match(clear.detail,/geringer Bewölkung/);assert.match(clear.detail,/Keine Entwarnung/);
  assert.equal(verification.trustState(observations[0],observations,[pass(13,95)]).code,'single','a cloudy later pass does not count against the hint');
  const repeated=verification.assessObservations([single,at(13.05,{latitude:52.403})]);
  const state=verification.trustState(repeated[0],repeated,[pass(13.05,10)]);
  assert.equal(state.code,'repeated');assert.equal(state.persistence.passes,2);assert.ok(state.later[0].redetected);
  const cross=verification.assessObservations([single,at(1.5,{satellite:'N20',dataset:'VIIRS_NOAA20_NRT',latitude:52.402})]);
  assert.equal(verification.trustState(cross[0],cross).code,'repeated-cross');
  assert.equal(verification.trustState({...single,context_kind:'industrial'},observations).code,'industrial');
  for(const result of [plain,clear,state])assert.ok(!/bestätigter Brand|ist ein Brand/.test(result.label+result.detail));
});
