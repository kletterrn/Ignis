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
test('time to reach the scar area and the inferred upwind start',()=>{
  const grid=spread.createGrid(52,13,500,50),arrival=new Float64Array(grid.size).fill(Infinity);
  for(let k=0;k<40;k++)arrival[k]=k*10; // one more cell (0.25 ha) every ten minutes
  assert.equal(lib.timeToArea({grid,arrival},2.5,600),90);
  assert.equal(lib.timeToArea({grid,arrival},50,600),null);
  // Wind from the west (blowing east): the start is inferred at the western end of the scar.
  const start=Date.parse('2020-07-01T12:00:00Z'),series=Array.from({length:24},(_,k)=>({time:start+(k-6)*3600000,wind:20,windFrom:270,temp:25,humidity:30,rain:0}));
  assert.ok(Math.abs(lib.meanWindTo(series,start,6)-90)<1e-6);
  const inferred=lib.upwindEnd(square(13,52,.02),series,start);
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
