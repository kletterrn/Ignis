const {test}=require('node:test');
const assert=require('node:assert/strict');
const fire=require('../static/firemodel.js');
const spread=require('../static/spread.js');
const scenarios=require('../static/scenarios.js');
const vegetation=require('../static/vegetation.js');
const dry={d1:6,d10:7,d100:8,herb:90,woody:100};
const hour=(wind,windFrom,extra={})=>({wind,windFrom,moisture:dry,...extra});
const uniform=(grid,model)=>new Uint8Array(grid.size).fill(model);
const cellOf=(grid,i,j)=>j*grid.nx+i;

test('torching-tree spotting distance follows Albini (1979) as transcribed in BehavePlus',()=>{
  // By hand: lodgepole-pine coefficients, 10 trees of 25 cm and 20 m, 20 mi/h at 20 ft, 15 m cover downwind.
  const dbh=25/2.54,height=20*3.280839895,flame=12.9*Math.pow(dbh,.453)*Math.pow(10,.4),duration=12.6*Math.pow(dbh,-.256)*Math.pow(10,-.2);
  assert.ok(height/flame>=.5&&height/flame<1,'this case uses the second row of firebrand factors');
  const lofted=3.64*Math.pow(duration,.391)*flame+height/2,cover=15*3.280839895;
  const expected=.000718*20*Math.sqrt(cover)*(.362+Math.sqrt(lofted/cover)/2*Math.log(lofted/cover))*1609.344;
  const distance=fire.torchingSpotDistance(20*88,15,{dbhCm:25,heightM:20,count:10});
  assert.ok(Math.abs(distance-expected)<1e-6,`${distance} vs ${expected}`);
  assert.ok(distance>600&&distance<1000,`about 0.5 miles, got ${distance} m`);
  // Torching trees throw farther than a 2 m surface fire in the same wind; more trees, farther.
  assert.ok(distance>fire.spotDistance(2,20*88,15));
  assert.ok(fire.torchingSpotDistance(20*88,15,{dbhCm:25,heightM:20,count:30})>distance);
  assert.equal(fire.torchingSpotDistance(0,15,{dbhCm:25,heightM:20,count:10}),0);
});

test('curing moves herbaceous load to dead fuel and speeds the fire; standard models are unchanged without it',()=>{
  const moist={d1:6,d10:7,d100:8,herb:60,woody:90};
  const green=fire.fuelBed(2,moist),half=fire.fuelBed(2,{...moist,cured:.5}),cured=fire.fuelBed(2,{...moist,cured:1});
  assert.ok(half.r0>green.r0&&cured.r0>half.r0,`${green.r0} < ${half.r0} < ${cured.r0}`);
  assert.equal(fire.fuelBed(2,{...moist,cured:0}).r0,green.r0);
  assert.equal(fire.fuelBed(9,{...moist,cured:1}).r0,fire.fuelBed(9,moist).r0,'a model without herbaceous load has nothing to cure');
  assert.throws(()=>fire.fuelBed(2,{...moist,cured:1.5}));
});

test('crown fire throws firebrands farther across a gap than surface fire does',()=>{
  // A 600 m strip of water east of the start: surface spotting cannot cross it, torching trees can.
  const grid=spread.createGrid(52,13,3000,30),fuel=uniform(grid,2),centre=Math.floor(grid.nx/2);
  for(let j=0;j<grid.ny;j++)for(let i=centre+20;i<centre+40;i++)fuel[cellOf(grid,i,j)]=0;
  const hours=Array.from({length:4},()=>hour(40,270));
  const crown={models:[2],canopyBaseM:.1,foliarMoisture:100},spotting={coverHeightM:{2:15},delayMin:10};
  const base={grid,fuel,ignition:[cellOf(grid,centre,centre)],hours,horizonMin:120,shelteredFactor:.3,crown};
  const surfaceOnly=spread.simulate({...base,spotting}),torching=spread.simulate({...base,spotting:{...spotting,crown:{dbhCm:25,heightM:20,count:10}}});
  const beyond=run=>{let count=0;for(let j=0;j<grid.ny;j++)for(let i=centre+40;i<grid.nx;i++)if(run.arrival[cellOf(grid,i,j)]<=120)count++;return count;};
  assert.ok(torching.crownFire,'the low canopy base makes the stand crown');
  assert.ok(fire.spotDistance(surfaceOnly.maxFlameM,fire.wind20ft(40),15)<600,'surface spotting falls short of the gap');
  assert.equal(beyond(surfaceOnly),0);assert.equal(surfaceOnly.crownSpots,0);
  assert.ok(torching.crownSpots>0&&beyond(torching)>0,'torching trees carry the fire across');
});

test('suppression: enough forces contain the fire, none or too few do not, and hot edges cannot be lined',()=>{
  const grid=spread.createGrid(52,13,1500,20),fuel=uniform(grid,1),centre=Math.floor(grid.nx/2);
  const hours=Array.from({length:5},()=>hour(8,270));
  const input={grid,fuel,ignition:[cellOf(grid,centre,centre)],hours,horizonMin:180,shelteredFactor:.2};
  const run=spread.simulate(input),front=spread.behaviour(input,run.arrival);
  const strong=spread.contain(grid,run.arrival,fuel,front,{groups:[{kind:'engine',count:20,atMin:10}]},180);
  const weak=spread.contain(grid,run.arrival,fuel,front,{groups:[{kind:'engine',count:1,atMin:150}]},180);
  const none=spread.contain(grid,run.arrival,fuel,front,{groups:[]},180);
  assert.ok(strong.containedMin!==null&&strong.containedMin<180,`contained after ${strong.containedMin} min`);
  assert.equal(weak.containedMin,null);assert.equal(none.containedMin,null);
  // The suppressed reading never burns more than the unsuppressed run and stops growing at containment.
  let more=0,after=0;
  for(let k=0;k<grid.size;k++){if(strong.arrival[k]<Infinity&&!(run.arrival[k]<=strong.arrival[k]))more++;if(strong.arrival[k]>strong.containedMin&&strong.arrival[k]<Infinity)after++;}
  assert.equal(more,0);assert.equal(after,0);
  // Line built grows with time and is reported per step.
  assert.ok(strong.steps.every((step,k)=>k===0||step.builtM>=strong.steps[k-1].builtM));
  // Flames above every force's limit: no line on that edge, no containment however many forces.
  const hot={...front,flame:Float32Array.from(front.flame,()=>5)};
  assert.equal(spread.contain(grid,run.arrival,fuel,hot,{groups:[{kind:'engine',count:100,atMin:0}]},180).containedMin,null);
  // Hand crews work only below 1.2 m flames: with 2 m flames they build nothing.
  const medium={...front,flame:Float32Array.from(front.flame,()=>2)};
  assert.equal(spread.contain(grid,run.arrival,fuel,medium,{groups:[{kind:'crew',count:100,atMin:0}]},180).builtM,0);
  // Production rates are the Fireline Handbook values converted from chains (20.1168 m).
  assert.equal(spread.PRODUCTION.engine.chainsPerHour[2],25);assert.equal(spread.PRODUCTION.crew.chainsPerHour[1],18);
});

test('the suppression reading of a scenario run is a third reading next to the unsuppressed ones',()=>{
  const run={grid:spread.createGrid(52,13,500,20)};
  run.fuel=uniform(run.grid,1);run.arrival=new Float64Array(run.grid.size).fill(Infinity);run.arrival[cellOf(run.grid,25,25)]=0;
  run.front={flame:new Float32Array(run.grid.size),crowned:new Uint8Array(run.grid.size)};
  const reading=scenarios.suppressionRun(run,scenarios.FORCES,60);
  assert.equal(reading.plan,scenarios.FORCES);assert.ok(reading.containedMin!==null,'a fire that does not spread is contained once forces arrive');
  assert.equal(run.arrival[cellOf(run.grid,25,25)],0,'the unsuppressed run is not changed');
});

test('vegetation: colour map, composite before the start, live fuel from greenness, only ever drier',()=>{
  assert.equal(vegetation.ndviOf(241,236,236,255),.0026);assert.equal(vegetation.ndviOf(0,24,1,255),.9951);
  assert.equal(vegetation.ndviOf(0,24,1,0),null,'transparent pixels are no data');
  assert.equal(vegetation.ndviOf(1,25,2,255),.9951,'nearest colour within a few levels');
  // The 16-day composite used ends before the start day.
  for(const start of ['2022-06-19T10:15:00Z','2020-04-20T10:37:00Z','2026-01-03T12:00:00Z']){
    const first=Date.parse(vegetation.currentPeriod(Date.parse(start))+'T00:00:00Z');
    assert.ok(first+16*86400000<=Date.parse(start.slice(0,10)+'T00:00:00Z'),start);
  }
  assert.equal(vegetation.recordMonths(Date.parse('2022-06-19T00:00:00Z')).length,24);
  assert.deepEqual(vegetation.liveFuel(0),{herb:30,woody:60,cured:1});assert.deepEqual(vegetation.liveFuel(1),{herb:120,woody:150,cured:0});
  const greenSite={greenness:.97},dryHeath={greenness:.18};
  assert.deepEqual(scenarios.liveFuelOf(scenarios.BASE,null),{herb:90,woody:100,cured:0});
  const green=scenarios.liveFuelOf(scenarios.BASE,greenSite),dryLive=scenarios.liveFuelOf(scenarios.BASE,dryHeath);
  assert.ok(green.herb<=90&&green.woody<=100,'a green signal never makes fuel moister than the fixed values');
  assert.ok(dryLive.herb<green.herb&&dryLive.cured>green.cured);
  assert.ok(scenarios.liveFuelOf(scenarios.WORST,dryHeath).cured>dryLive.cured,'the unfavourable scenario takes greenness 0.2 lower');
});

test('vegetation greenness from synthetic composites: median of vegetated pixels against their own two-year range',async()=>{
  // Every record tile ranges 0.2 (winter) to 0.8 (summer); the current composite shows 0.5: greenness 0.5.
  const colour=value=>{for(let r=0;r<256;r++)for(let g=0;g<256;g++)for(let b=0;b<256;b+=1){const v=vegetation.ndviOf(r,g,b,255);if(v!==null&&Math.abs(v-value)<.006)return [r,g,b];}return null;};
  const paletteFor={};
  const tile=value=>{const rgb=paletteFor[value]||(paletteFor[value]=colour(value)),data=new Uint8ClampedArray(256*256*4);for(let k=0;k<256*256;k++)data.set([...rgb,255],4*k);return {width:256,height:256,data};};
  const start=Date.parse('2022-06-19T10:00:00Z'),current=vegetation.currentPeriod(start);
  const loadTile=async url=>url.includes('16Day')?(url.includes(current)?tile(.5):null):tile(/-(0[6-9])-01\//.test(url)?.8:.2);
  const result=await vegetation.greenness(13,52,start,loadTile,1000);
  assert.ok(Math.abs(result.greenness-.5)<.03,`greenness ${result.greenness}`);
  assert.equal(result.composite,current);assert.equal(result.months,24);
  await assert.rejects(vegetation.greenness(13,52,start,async()=>null,1000));
});
