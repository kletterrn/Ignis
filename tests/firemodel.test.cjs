const {test}=require('node:test');
const assert=require('node:assert/strict');
const fire=require('../static/firemodel.js');
const reference={d1:8,d10:8,d100:8,herb:100,woody:100};

// Verification case of BehavePlus V6 (fire-behavior-simulator test suite, C. Bevins): fuel model 10,
// moisture 5/7/9 % dead and 50/150 % live, 880 ft/min midflame wind blowing across a 25 % slope.
test('fuel model 10 matches the BehavePlus V6 verification case',()=>{
  const bed=fire.fuelBed(10,{d1:5,d10:7,d100:9,herb:50,woody:150});
  const head=fire.spreadVector(bed,880,Math.PI/2,.25,0);
  const close=(actual,expected,label)=>assert.ok(Math.abs(actual/expected-1)<.003,`${label}: ${actual} vs ${expected}`);
  // The remaining 0.2 % comes from the tons/acre fuel loads, which BehavePlus stores rounded in lb/ft².
  close(bed.r0,.679008609,'no-wind no-slope rate');
  close(fire.windFactor(bed,880),26.2981121,'wind factor');
  close(fire.slopeFactor(bed,.25),1.11446325,'slope factor');
  close(head.ros,18.5516803,'heading rate');
  close(head.direction*180/Math.PI,87.5733674,'heading direction');
  close(head.effectiveWind,880.551944,'effective wind');
  close(1/Math.sqrt(1-head.eccentricity**2),3.50156802,'length-to-width');
  close(bed.heatPerArea,1261.19294,'heat per unit area');
});

// Anderson (1982, GTR INT-122) lists rate of spread (chains/h) and flame length (ft) for 5 mi/h
// midflame wind, 8 % dead and 100 % live moisture. Those figures predate the BEHAVE live-fuel
// revision and are rounded, so this is a plausibility band, not an exact oracle.
const anderson={1:[78,4],2:[35,6],3:[104,12],4:[75,19],5:[18,4],6:[32,6],7:[20,5],8:[1.6,1],9:[7.5,2.6],10:[7.9,4.8],11:[6,3.5],12:[13,8],13:[13.5,10.5]};
test('all 13 standard fuel models stay close to the published 1982 behaviour table',()=>{
  for(const [id,[chains,flameFt]] of Object.entries(anderson)){
    const bed=fire.fuelBed(id,reference),ros=bed.r0*(1+fire.windFactor(bed,5*fire.FTMIN_PER_MPH));
    const flame=fire.intensity(bed,ros).flameM*fire.FT_PER_M,live=fire.FUEL_MODELS[id].herb+fire.FUEL_MODELS[id].woody>0;
    assert.ok(Math.abs(flame/flameFt-1)<.12,`fuel model ${id}: flame ${flame.toFixed(2)} vs ${flameFt} ft`);
    assert.ok(Math.abs(ros*fire.CHAINS_PER_HOUR/chains-1)<(live?.3:.1),`fuel model ${id}: ${(ros*fire.CHAINS_PER_HOUR).toFixed(2)} vs ${chains} ch/h`);
  }
});

test('moisture of extinction stops spread and drier fuel always spreads faster',()=>{
  assert.equal(fire.fuelBed(1,{...reference,d1:12}).r0,0);
  assert.equal(fire.fuelBed(1,{...reference,d1:30}).r0,0);
  let previous=Infinity;
  for(const d1 of [3,6,9,11]){const r=fire.fuelBed(1,{...reference,d1}).r0;assert.ok(r<previous&&r>0);previous=r;}
  assert.throws(()=>fire.fuelBed(99,reference));assert.throws(()=>fire.fuelBed(1,{...reference,d1:NaN}));
});

test('wind and slope combine as vectors and shape the ellipse',()=>{
  const bed=fire.fuelBed(1,reference),north=0,east=Math.PI/2;
  const calm=fire.spreadVector(bed,0,north,0,0);
  assert.equal(calm.eccentricity,0);assert.ok(Math.abs(calm.ros-bed.r0)<1e-9);
  const wind=fire.spreadVector(bed,440,east,0,0);
  assert.ok(Math.abs(wind.direction-east)<1e-9);
  assert.ok(Math.abs(wind.effectiveWind-440)<1e-6);
  // BehavePlus length-to-breadth: 1 + 0.25 × 5 mi/h = 2.25.
  assert.ok(Math.abs(1/Math.sqrt(1-wind.eccentricity**2)-2.25)<1e-9);
  const aligned=fire.spreadVector(bed,440,east,.3,east),opposed=fire.spreadVector(bed,440,east,.3,east+Math.PI),cross=fire.spreadVector(bed,440,east,.3,north);
  assert.ok(aligned.ros>wind.ros&&opposed.ros<wind.ros);
  assert.ok(cross.direction>0&&cross.direction<east);
  // Heading, flanking and backing rates of the ellipse.
  assert.ok(Math.abs(fire.directional(wind.ros,wind.eccentricity,0)-wind.ros)<1e-9);
  assert.ok(Math.abs(fire.directional(wind.ros,wind.eccentricity,Math.PI)-wind.ros*(1-wind.eccentricity)/(1+wind.eccentricity))<1e-9);
  const strong=fire.spreadVector(bed,1e6,east,0,0),unlimited=fire.spreadVector(bed,1e6,east,0,0,false);
  assert.ok(strong.effectiveWind<=.9*bed.reaction+1e-6&&unlimited.ros>strong.ros);
});

test('wind adjustment separates open fuels from fuels below a canopy',()=>{
  const grass=fire.fuelBed(1,reference),litter=fire.fuelBed(9,reference);
  assert.ok(Math.abs(fire.windAdjustment(grass,.2)-.36)<.02);
  assert.equal(fire.windAdjustment(litter,.2),.2);
  assert.ok(Math.abs(fire.wind20ft(23)/fire.FTMIN_PER_MPH-12.43)<.05);
  assert.equal(fire.wind20ft(-3),0);
});

test('dead fuel moisture follows humidity with time lag and rain wets fine fuel',()=>{
  assert.ok(Math.abs(fire.equilibriumMoisture(25,30)-5.89)<.05);
  assert.ok(fire.equilibriumMoisture(10,90)>18);
  const dry=Array.from({length:48},()=>({temp:28,humidity:25,rain:0}));
  const series=fire.deadMoistureSeries(dry),last=series.at(-1);
  assert.ok(Math.abs(last.d1-1.03*fire.equilibriumMoisture(28,25))<.01&&last.d10>last.d1);
  const wet=fire.deadMoistureSeries([...dry,{temp:18,humidity:95,rain:2},{temp:26,humidity:35,rain:0},{temp:28,humidity:25,rain:0}]);
  assert.equal(wet[48].d1,35);
  assert.ok(wet[49].d1<wet[48].d1&&wet[49].d1>last.d1&&wet[50].d10>last.d10);
  assert.throws(()=>fire.deadMoistureSeries([{temp:NaN,humidity:NaN}]));
});

test('crown-fire threshold and suppression classes follow their published definitions',()=>{
  assert.ok(Math.abs(fire.crownThreshold(2,100)-476)<2);
  assert.ok(Math.abs(fire.crownThreshold(4,100)-1347)<3);
  const calm=fire.crownRate(reference,0),windy=fire.crownRate(reference,fire.wind20ft(40));
  assert.ok(windy>calm&&calm>0);
  assert.deepEqual([.5,1.2,2.4,3.4].map(fire.suppressionClass),[1,2,3,4]);
});
