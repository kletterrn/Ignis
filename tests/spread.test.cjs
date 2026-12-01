const {test}=require('node:test');
const assert=require('node:assert/strict');
const fire=require('../static/firemodel.js');
const spread=require('../static/spread.js');
const dry={d1:6,d10:7,d100:8,herb:90,woody:100};
const hour=(wind,windFrom,extra={})=>({wind,windFrom,moisture:dry,...extra});
const uniform=(grid,model)=>new Uint8Array(grid.size).fill(model);
const centre=grid=>((grid.ny-1)/2)*grid.nx+(grid.nx-1)/2;
const cellOf=(grid,i,j)=>j*grid.nx+i;

test('uniform fuel and steady wind reproduce the analytical fire ellipse',()=>{
  const grid=spread.createGrid(52,13,1500,20),bed=fire.fuelBed(1,dry);
  const midflame=fire.wind20ft(10)*fire.windAdjustment(bed,.2),head=fire.spreadVector(bed,midflame,Math.PI/2,0,0);
  const ros=head.ros/fire.FT_PER_M,back=fire.directional(ros,head.eccentricity,Math.PI),minutes=45;
  const run=spread.simulate({grid,fuel:uniform(grid,1),ignition:[centre(grid)],hours:[hour(10,270)],horizonMin:minutes});
  const mid=(grid.nx-1)/2,row=j=>Array.from({length:grid.nx},(_,i)=>run.arrival[cellOf(grid,i,j)]);
  const east=row(mid).findLastIndex(v=>v<=minutes)-mid,west=mid-row(mid).findIndex(v=>v<=minutes);
  assert.ok(Math.abs(east*grid.cell-ros*minutes)<=Math.max(grid.cell,.03*ros*minutes),`head ${east*grid.cell} m vs ${ros*minutes} m`);
  assert.ok(Math.abs(west*grid.cell-back*minutes)<=1.5*grid.cell,`back ${west*grid.cell} m vs ${back*minutes} m`);
  const semiMajor=(ros+back)*minutes/2,ratio=1/Math.sqrt(1-head.eccentricity**2),analytic=Math.PI*semiMajor*semiMajor/ratio/10000;
  const stats=spread.summary(grid,run.arrival,minutes,13,52);
  assert.ok(Math.abs(stats.areaHa/analytic-1)<.1,`area ${stats.areaHa} ha vs ${analytic} ha`);
  assert.ok(Math.abs(stats.bearingDeg-90)<3&&Math.abs(stats.reachM-ros*minutes)<=Math.max(grid.cell,.03*ros*minutes));
  assert.ok(Math.abs(run.start.rosMPerMin-ros)<1e-4&&Math.abs(run.start.directionDeg-90)<1e-4&&!run.reachedEdge);
  assert.ok(Math.abs(run.start.flameM-fire.intensity(bed,head.ros).flameM)<1e-4);
  // Cells just beyond the horizon keep a time so contours can be interpolated.
  assert.ok(run.arrival.some(v=>v>minutes&&v<Infinity));
});

test('a wind shift between forecast hours turns the fire',()=>{
  const grid=spread.createGrid(52,13,2500,25),run=spread.simulate({grid,fuel:uniform(grid,1),ignition:[centre(grid)],hours:[hour(12,270),hour(12,180)],horizonMin:120});
  const first=spread.summary(grid,run.arrival,60,13,52),second=spread.summary(grid,run.arrival,120,13,52);
  assert.ok(Math.abs(first.bearingDeg-90)<4);
  assert.ok(second.bearingDeg>20&&second.bearingDeg<70&&second.areaHa>2*first.areaHa);
});

test('water and built-up cells stop the fire, including diagonal gaps',()=>{
  const grid=spread.createGrid(52,13,600,20),mid=(grid.nx-1)/2;
  const straight=uniform(grid,1);for(let j=0;j<grid.ny;j++)straight[cellOf(grid,mid+6,j)]=0;
  const run=spread.simulate({grid,fuel:straight,ignition:[centre(grid)],hours:[hour(20,270)],horizonMin:60});
  for(let j=0;j<grid.ny;j++)for(let i=mid+6;i<grid.nx;i++)assert.equal(run.arrival[cellOf(grid,i,j)],Infinity);
  assert.ok(run.arrival[cellOf(grid,mid+5,mid)]<60);
  const diagonal=uniform(grid,1);for(let k=0;k<grid.nx;k++)diagonal[cellOf(grid,k,grid.ny-1-k)]=0;
  const second=spread.simulate({grid,fuel:diagonal,ignition:[cellOf(grid,mid-8,mid-8)],hours:[hour(20,225)],horizonMin:60});
  assert.ok(second.arrival[cellOf(grid,mid-1,mid)]<60);
  for(let j=0;j<grid.ny;j++)for(let i=0;i<grid.nx;i++)if(i+j>grid.nx-1)assert.equal(second.arrival[cellOf(grid,i,j)],Infinity);
  const lake=spread.simulate({grid,fuel:new Uint8Array(grid.size),ignition:[centre(grid)],hours:[hour(20,270)],horizonMin:60});
  assert.equal(lake.burnableIgnition,0);assert.equal(lake.start,null);
  assert.equal(lake.arrival.filter(v=>v<Infinity).length,1);
});

test('fire runs faster upslope than downslope and terrain is derived from elevation',()=>{
  const grid=spread.createGrid(47.5,11,400,20),elevation=new Float32Array(grid.size);
  for(let j=0;j<grid.ny;j++)for(let i=0;i<grid.nx;i++)elevation[cellOf(grid,i,j)]=600+.4*j*grid.cell;
  const land=spread.terrain(grid,elevation),c=centre(grid);
  assert.ok(Math.abs(land.tan[c]-.4)<1e-4&&Math.abs(land.upslope[c])<1e-6);
  const run=spread.simulate({grid,fuel:uniform(grid,9),...land,ignition:[c],hours:[hour(0,0)],horizonMin:60});
  const mid=(grid.nx-1)/2,up=run.arrival[cellOf(grid,mid,mid+2)],down=run.arrival[cellOf(grid,mid,mid-2)];
  assert.ok(up<down&&Math.abs(run.start.directionDeg)<1e-6,`up ${up} down ${down}`);
});

test('rain or snow hours hold the fire, which resumes when fuel dries',()=>{
  const grid=spread.createGrid(52,13,800,20),wet={d1:35,d10:20,d100:15,herb:90,woody:100};
  const hours=[{wind:15,windFrom:270,moisture:wet},hour(15,270,{blocked:true}),hour(15,270)];
  const run=spread.simulate({grid,fuel:uniform(grid,1),ignition:[centre(grid)],hours,horizonMin:180});
  assert.equal(spread.summary(grid,run.arrival,120,13,52).areaHa,grid.cell*grid.cell/10000);
  const reached=[...run.arrival].filter(v=>v>0&&v<Infinity);
  assert.ok(reached.length>10&&Math.min(...reached)>120);
});

test('crown-fire potential applies only above the initiation threshold in listed stands',()=>{
  const grid=spread.createGrid(52,13,2000,40),stand={models:[10],canopyBaseM:2,foliarMoisture:100};
  const base={grid,fuel:uniform(grid,10),ignition:[centre(grid)],hours:[hour(45,270)],horizonMin:60,shelteredFactor:.3};
  const surface=spread.simulate(base),crown=spread.simulate({...base,crown:stand});
  assert.equal(surface.crownFire,false);assert.equal(crown.crownFire,true);
  assert.ok(crown.start.crownFire&&crown.start.flameM===null&&Math.abs(crown.start.rosMPerMin-fire.crownRate(dry,fire.wind20ft(45))/fire.FT_PER_M)<1e-3);
  assert.ok(spread.summary(grid,crown.arrival,60,13,52).reachM>2*spread.summary(grid,surface.arrival,60,13,52).reachM);
  assert.equal(spread.simulate({...base,hours:[hour(10,270)],crown:stand}).crownFire,false);
  assert.equal(spread.simulate({...base,crown:{...stand,models:[9]}}).crownFire,false);
});

test('isochrones are closed GeoJSON rings with holes for unburnable islands',()=>{
  const grid=spread.createGrid(52,13,700,20),fuel=uniform(grid,1),mid=(grid.nx-1)/2;
  for(let j=mid-1;j<=mid+1;j++)for(let i=mid+4;i<=mid+6;i++)fuel[cellOf(grid,i,j)]=0;
  const run=spread.simulate({grid,fuel,ignition:[centre(grid)],hours:[hour(8,270)],horizonMin:90});
  const polygons=spread.isochrone(grid,run.arrival,90);
  assert.equal(polygons.length,1);assert.equal(polygons[0].length,2);
  const ringArea=ring=>{let a=0;for(let k=0;k+1<ring.length;k++)a+=ring[k][0]*ring[k+1][1]-ring[k+1][0]*ring[k][1];return a/2;};
  for(const ring of polygons[0])assert.deepEqual(ring[0],ring.at(-1));
  assert.ok(ringArea(polygons[0][0])>0&&ringArea(polygons[0][1])<0);
  const metres=ring=>Math.abs(ringArea(ring.map(([lon,lat])=>[grid.col(lon)*grid.cell,grid.row(lat)*grid.cell])));
  const area=(metres(polygons[0][0])-metres(polygons[0][1]))/10000,counted=spread.summary(grid,run.arrival,90,13,52).areaHa;
  assert.ok(Math.abs(area/counted-1)<.08,`${area} vs ${counted}`);
  assert.deepEqual(spread.isochrone(grid,new Float64Array(grid.size).fill(Infinity),60),[]);
  const smaller=spread.isochrone(grid,run.arrival,30);
  assert.ok(metres(smaller[0][0])<metres(polygons[0][0]));
});

test('land-cover polygons rasterize with holes and scenario envelopes take the earliest arrival',()=>{
  const grid=spread.createGrid(52,13,500,20),target=new Uint8Array(grid.size);
  const square=half=>{const [w,s]=grid.lonLat((grid.nx-1)/2-half,(grid.ny-1)/2-half),[e,n]=grid.lonLat((grid.nx-1)/2+half,(grid.ny-1)/2+half);return [[w,s],[e,s],[e,n],[w,n],[w,s]];};
  assert.equal(spread.rasterize(grid,target,[square(10.5),square(4.5)],9),21*21-9*9);
  assert.equal(target[centre(grid)],0);assert.equal(target[cellOf(grid,(grid.nx-1)/2+7,(grid.ny-1)/2)],9);
  assert.equal(spread.rasterize(grid,target,[[[0,0],[1,0],[1,1],[0,0]]],5),0);
  // Multipolygon member ways may arrive unjoined: two open halves fill like one ring.
  const [a,b,c,d]=square(2.5),halves=new Uint8Array(grid.size);
  assert.equal(spread.rasterize(grid,halves,[[a,b,c],[c,d,a]],4),25);
  assert.equal(spread.cellsInCircle(grid,13,52,45).length,21);
  assert.equal(spread.cellsInCircle(grid,13,52,1).length,1);
  const base={grid,fuel:uniform(grid,1),ignition:[centre(grid)],hours:[hour(15,270)],horizonMin:30};
  const left=spread.simulate({...base,windOffsetDeg:-20}),right=spread.simulate({...base,windOffsetDeg:20}),merged=spread.envelope([left.arrival,right.arrival]);
  const area=a=>spread.summary(grid,a,30,13,52).areaHa;
  assert.ok(area(merged)>area(left.arrival)&&area(merged)>area(right.arrival));
  assert.ok(spread.summary(grid,left.arrival,30,13,52).bearingDeg<90&&spread.summary(grid,right.arrival,30,13,52).bearingDeg>90);
  const [lon,lat]=grid.lonLat((grid.nx-1)/2+10,(grid.ny-1)/2);
  assert.ok(spread.earliestNear(grid,merged,lon,lat,60)<=merged[cellOf(grid,(grid.nx-1)/2+10,(grid.ny-1)/2)]);
  assert.throws(()=>spread.simulate({...base,ignition:[]}));assert.throws(()=>spread.createGrid(95,0,100,10));
});
