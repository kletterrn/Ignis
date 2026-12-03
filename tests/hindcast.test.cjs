const {test}=require('node:test');
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const lib=require('../validation/hindcast/lib.cjs');
const {spread,scenarios}=lib;

// Minimal PNG writer for the decoder check: 8-bit RGB, one filter type per row.
function png(width,height,rgb,filters){
  const stride=width*3,raw=Buffer.alloc(height*(stride+1));
  for(let y=0;y<height;y++){
    const filter=filters[y%filters.length];raw[y*(stride+1)]=filter;
    for(let x=0;x<stride;x++){
      const at=y*stride+x,left=x>=3?rgb[at-3]:0,up=y?rgb[at-stride]:0,corner=y&&x>=3?rgb[at-stride-3]:0;
      const p=left+up-corner,a=Math.abs(p-left),b=Math.abs(p-up),c=Math.abs(p-corner);
      const predicted=[0,left,up,(left+up)>>1,a<=b&&a<=c?left:b<=c?up:corner][filter];
      raw[y*(stride+1)+1+x]=(rgb[at]-predicted)&255;
    }
  }
  const chunk=(type,data)=>{const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,'latin1');data.copy(out,8);return out;};
  const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
test('the PNG reader for elevation tiles undoes every row filter',()=>{
  const width=7,height=10,rgb=Uint8Array.from({length:width*height*3},(_,k)=>(k*37+(k>>3)*11)%256);
  const decoded=lib.decodePng(png(width,height,rgb,[0,1,2,3,4]));
  assert.equal(decoded.width,width);assert.equal(decoded.channels,3);
  assert.deepEqual([...decoded.pixels],[...rgb]);
  assert.throws(()=>lib.decodePng(Buffer.from('not a png file at all')),/PNG/);
});

const square=(lon,lat,halfDeg)=>[[[lon-halfDeg,lat-halfDeg/1.6],[lon+halfDeg,lat-halfDeg/1.6],[lon+halfDeg,lat+halfDeg/1.6],[lon-halfDeg,lat+halfDeg/1.6],[lon-halfDeg,lat-halfDeg/1.6]]];
test('comparison with a scar: identical areas agree fully, a displaced model does not',()=>{
  const origin={lon:13,lat:52},rings=square(13.01,52,.01);
  const reference=lib.referenceGrid(origin,rings,[2000]);
  const grid=spread.createGrid(52,13,2000,25),mask=new Uint8Array(grid.size);
  spread.rasterize(grid,mask,rings,1);
  const same={grid,arrival:Float64Array.from(mask,value=>value?30:Infinity)};
  const equal=lib.compare(reference,same,60,origin);
  assert.ok(Math.abs(equal.areaRatio-1)<.03&&equal.iou>.95&&equal.scarCovered>.97&&equal.modelInsideScar>.97,JSON.stringify(equal));
  assert.ok(equal.directionErrorDeg<=2&&Math.abs(equal.scarCentreBearing-90)<=3,JSON.stringify(equal));
  assert.equal(lib.compare(reference,same,20,origin).modelHa,0,'nothing has burned before the arrival time');
  // The same shape placed west of the start instead of east: equal area, no overlap, opposite direction.
  const west=new Uint8Array(grid.size);spread.rasterize(grid,west,square(12.99,52,.01),1);
  const other=lib.compare(reference,{grid,arrival:Float64Array.from(west,value=>value?30:Infinity)},60,origin);
  assert.ok(Math.abs(other.areaRatio-1)<.03&&other.iou===0&&other.directionErrorDeg>170,JSON.stringify(other));
  // Area is counted on the reference grid, also for a model grid with other cells.
  const coarse=spread.createGrid(52,13,2000,100),coarseMask=new Uint8Array(coarse.size);spread.rasterize(coarse,coarseMask,rings,1);
  const resampled=lib.compare(reference,{grid:coarse,arrival:Float64Array.from(coarseMask,value=>value?30:Infinity)},60,origin);
  assert.ok(Math.abs(resampled.areaRatio-1)<.15&&resampled.iou>.8,JSON.stringify(resampled));
});
test('time to reach the scar area and the inferred upwind start',async()=>{
  const grid=spread.createGrid(52,13,500,50),arrival=new Float64Array(grid.size).fill(Infinity);
  for(let k=0;k<40;k++)arrival[k]=k*10; // one more cell (0.25 ha) every ten minutes
  assert.equal(lib.timeToArea({grid,arrival},2.5,600),90);
  assert.equal(lib.timeToArea({grid,arrival},50,600),null);
  // Wind from the west (blowing east): the start is inferred at the western end of the scar.
  const start=Date.parse('2020-07-01T12:00:00Z'),series=Array.from({length:24},(_,k)=>({time:start+(k-6)*3600000,wind:20,windFrom:270,temp:25,humidity:30,rain:0}));
  assert.ok(Math.abs(lib.meanWindTo(series,start,6)-90)<1e-6);
  const inferred=await lib.upwindEnd(square(13,52,.02),series,start);
  assert.ok(inferred.lon<12.983&&Math.abs(inferred.lat-52)<.003,JSON.stringify(inferred));
});
test('the shared scenario run is the one the dashboard uses and needs no network with uniform fuel',async()=>{
  const start=Date.parse('2020-07-01T12:00:00Z'),series=Array.from({length:96},(_,k)=>({time:start+(k-72)*3600000,wind:20,windFrom:270,gust:40,temp:28,humidity:30,rain:0}));
  const origin={lon:13,lat:52,radiusM:30},hours={};
  for(const scenario of [scenarios.BASE,scenarios.WORST])hours[scenario.key]=scenarios.scenarioHours(series,start,6,scenario);
  assert.equal(hours.base.length,7);
  assert.ok(hours.worst[0].wind>hours.base[0].wind&&hours.worst[0].moisture.d1<hours.base[0].moisture.d1);
  assert.throws(()=>scenarios.scenarioHours(series,start,48,scenarios.BASE),error=>error.code==='weather_coverage');
  const context={origin,hours,horizonMin:360,forest:5,crops:true,fuel:5,loadCover:async()=>{throw new Error('not used');},loadElevation:async grid=>new Float32Array(grid.size)};
  const base=await scenarios.scenarioRun(context,scenarios.BASE),worst=await scenarios.scenarioRun(context,scenarios.WORST);
  const area=run=>spread.summary(run.grid,run.arrival,360,origin.lon,origin.lat);
  assert.ok(base.burnableIgnition>0&&area(base).areaHa>0&&area(worst).areaHa>area(base).areaHa);
  assert.ok(Math.abs(area(worst).bearingDeg-90)<25,'spread runs downwind');
  assert.equal(scenarios.cropsBurn('auto',Date.parse('2020-07-01T12:00:00Z')),true);
  assert.equal(scenarios.cropsBurn('auto',Date.parse('2020-12-01T12:00:00Z')),false);
  assert.equal(scenarios.cropsBurn('yes',Date.parse('2020-12-01T12:00:00Z')),true);
});
test('scenario definitions: pine forest as timber with grass, and the unfavourable run never falls behind the base run',async()=>{
  const {BASE,WORST}=scenarios;
  assert.equal(BASE.fuels[5],2);assert.equal(WORST.fuels[5],2);assert.equal(BASE.crown,null);
  assert.deepEqual(WORST.crown.models,[2]);
  assert.ok(WORST.gustShare>BASE.gustShare&&WORST.drier>BASE.drier&&WORST.offsets.includes(0)&&WORST.offsets.length===3);
  // Same land-cover classes in both, and each unfavourable fuel at least as fast as the base fuel of that class.
  const moisture={d1:6,d10:7,d100:8,herb:90,woody:100},rate=(model,shelter)=>{const bed=lib.fire.fuelBed(model,moisture);return lib.fire.spreadVector(bed,lib.fire.wind20ft(20)*lib.fire.windAdjustment(bed,shelter),0,0,0).ros;};
  for(const cover of [1,2,3,4,5])assert.ok(rate(WORST.fuels[cover],WORST.shelteredFactor)>=rate(BASE.fuels[cover],BASE.shelteredFactor),`cover class ${cover}`);
  const start=Date.parse('2020-07-01T12:00:00Z'),origin={lon:13,lat:52,radiusM:30};
  // Calm and damp, ordinary summer afternoon, hot and gusty: in conifer forest and in open grassland.
  for(const [wind,gust,temp,humidity] of [[5,9,18,70],[14,30,27,38],[28,60,34,22]])for(const cover of [5,1]){
    const series=Array.from({length:96},(_,k)=>({time:start+(k-72)*3600000,wind,windFrom:250,gust,temp,humidity,rain:0})),hours={};
    for(const scenario of [BASE,WORST])hours[scenario.key]=scenarios.scenarioHours(series,start,6,scenario);
    const context={origin,hours,horizonMin:360,forest:5,crops:true,fuel:cover,loadCover:async()=>{throw new Error('not used');},loadElevation:async grid=>new Float32Array(grid.size)};
    const base=await scenarios.scenarioRun(context,BASE),worst=await scenarios.scenarioRun(context,WORST);
    const area=run=>lib.areaAt(run,360);
    assert.ok(area(worst)>=area(base),`unfavourable ${area(worst)} ha is below base ${area(base)} ha at wind ${wind}, cover ${cover}`);
  }
});
test('the stored hindcast belongs to the scenario definitions that are shipped',()=>{
  const fs=require('node:fs'),path=require('node:path'),folder=path.join(__dirname,'..','validation','hindcast');
  const results=JSON.parse(fs.readFileSync(path.join(folder,'results.json'),'utf8')),catalogue=JSON.parse(fs.readFileSync(path.join(folder,'fires.json'),'utf8'));
  // Changing a scenario without rerunning `node validation/hindcast/run.cjs` fails here.
  assert.deepEqual(results.scenarios.after,JSON.parse(JSON.stringify([scenarios.BASE,scenarios.WORST])));
  const earlier=require('../validation/hindcast/scenarios-before.cjs');
  assert.deepEqual(results.scenarios.before,JSON.parse(JSON.stringify([earlier.BASE,earlier.WORST])));
  assert.deepEqual(results.scenarios.previous,JSON.parse(JSON.stringify([earlier.PREVIOUS.BASE,earlier.PREVIOUS.WORST])));
  // Every fire in the catalogue was run, or (collected fires only) is listed with the reason it could not be.
  const failed=new Set((results.failed||[]).map(item=>item.id));
  assert.deepEqual(results.fires.map(fire=>fire.id),catalogue.fires.filter(fire=>!failed.has(fire.id)).map(fire=>fire.id));
  for(const fire of catalogue.fires)if(failed.has(fire.id))assert.ok(fire.collected,`${fire.id} was researched by hand and must run`);
  for(const fire of catalogue.fires){
    assert.ok(['tuning','control'].includes(fire.role)&&!Number.isNaN(Date.parse(fire.startUtc))&&fire.startBasis&&fire.observations.length,fire.id);
    if(failed.has(fire.id))continue;
    for(const kind of ['weather-'+fire.id+'.json','perimeter-'+fire.id+'.geojson'])assert.ok(fs.existsSync(path.join(folder,'inputs',kind)),kind);
  }
  // Collected fires: every report keeps its source, and only verified fires are marked verified.
  for(const fire of catalogue.fires.filter(fire=>fire.collected)){
    assert.ok(fire.startSource&&fire.startSource.url,fire.id);
    for(const item of fire.observations)assert.ok(item.source&&item.source.url&&item.source.quote,`${fire.id} report without source`);
    if(fire.verified)assert.ok(fire.observations.every(item=>item.verified),`${fire.id} is verified but uses an unverified report`);
  }
  assert.ok(catalogue.fires.some(fire=>fire.role==='tuning'));
});
