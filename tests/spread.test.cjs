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

test('a grass-rich stand above the threshold is flagged as crown fire and keeps its faster surface rate',()=>{
  // Timber with grass (model 2) outruns the active crown-fire rate at this wind: the flag is set, the rate is not lowered.
  const grid=spread.createGrid(52,13,2000,40),stand={models:[2],canopyBaseM:2,foliarMoisture:100},bed=fire.fuelBed(2,dry);
  const head=fire.spreadVector(bed,fire.wind20ft(45)*fire.windAdjustment(bed,.3),Math.PI/2,0,0),crownRate=fire.crownRate(dry,fire.wind20ft(45));
  assert.ok(head.ros>crownRate&&fire.intensity(bed,head.ros).kwPerM>fire.crownThreshold(2,100),'premise: surface fire is the faster one and above the threshold');
  const base={grid,fuel:uniform(grid,2),ignition:[centre(grid)],hours:[hour(45,270),hour(45,270)],horizonMin:45};
  const surface=spread.simulate(base),flagged=spread.simulate({...base,crown:stand});
  assert.equal(surface.crownFire,false);assert.equal(flagged.crownFire,true);
  assert.ok(flagged.start.crownFire&&Math.abs(flagged.start.rosMPerMin-head.ros/fire.FT_PER_M)<1e-3);
  assert.deepEqual([...flagged.arrival],[...surface.arrival],'the flag alone changes no arrival time');
  const front=spread.behaviour({...base,crown:stand},flagged.arrival),reached=[...flagged.arrival.keys()].filter(k=>flagged.arrival[k]<=45&&flagged.arrival[k]>0);
  assert.ok(reached.some(k=>front.crowned[k]===1&&front.klass[k]===4));
  assert.ok(reached.every(k=>front.rate[k]<=head.ros/fire.FT_PER_M+1e-6),'no cell moves faster than the head');
  // A light wind stays below the threshold and is not flagged.
  assert.equal(spread.simulate({...base,hours:[hour(4,270),hour(4,270)],crown:stand}).crownFire,false);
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

test('the fire picture is transparent ahead of the front, bright at it and dark behind it',()=>{
  const grid=spread.createGrid(52,13,1000,20),fuel=uniform(grid,1),mid=(grid.nx-1)/2;
  for(let j=0;j<grid.ny;j++)fuel[cellOf(grid,mid+30,j)]=0;
  const run=spread.simulate({grid,fuel,ignition:[centre(grid)],hours:[hour(8,270),hour(8,270),hour(8,270)],horizonMin:120});
  const size=grid.nx*2,style={glow:10,stops:[[-.2,255,240,170,0],[0,255,246,200,1],[1,150,32,16,.8],[3,38,24,20,.6]]};
  const pixels=spread.paint(grid,run.arrival,60,size,style);
  assert.equal(pixels.length,size*size*4);
  // Pixel over the centre of cell (i, j): rows run north to south.
  const at=(i,j)=>{const k=((size-1-(2*j+1))*size+2*i+1)*4;return [...pixels.slice(k,k+4)];};
  const east=i=>run.arrival[cellOf(grid,i,mid)],head=Array.from({length:grid.nx-mid},(_,k)=>mid+k).findLast(i=>east(i)<=60);
  const ahead=at(head+3,mid),front=at(head-1,mid),behind=at(mid,mid);
  assert.equal(ahead[3],0,'nothing is drawn where the fire has not arrived');
  assert.ok(front[3]>200&&front[0]>200&&front[1]>120,`front glows: ${front}`);
  assert.ok(behind[3]>140&&behind[3]<170&&behind[0]<60,`burned area is dark and translucent: ${behind}`);
  // The edge moves continuously between cell centres as time advances.
  const edge=minutes=>{const row=spread.paint(grid,run.arrival,minutes,size,style);let last=0;for(let px=0;px<size;px++)if(row[((size-1-(2*mid+1))*size+px)*4+3]>0)last=px;return last;};
  const positions=[60,61,62,63,64].map(edge);
  assert.ok(positions.every((p,k)=>k===0||p>=positions[k-1])&&positions[4]>positions[0]&&new Set(positions).size>=3,String(positions));
  // Unburnable land stays clear even after the fire has passed around it, and a supplied buffer is reused.
  assert.deepEqual([...spread.paint(grid,run.arrival,60,size,{...style,window:[-.5,-.5,grid.nx-.5,grid.ny-.5]})],[...pixels]);
  const late=spread.paint(grid,run.arrival,120,size,style,pixels);
  assert.equal(late,pixels);
  assert.equal(late[((size-1-(2*mid+1))*size+2*(mid+30)+1)*4+3],0);
  assert.ok(spread.paint(grid,new Float64Array(grid.size).fill(Infinity),60,8,style).every(v=>v===0));
});

test('the timeline finds the cells burning at a moment, which is where flames and smoke are drawn',()=>{
  const grid=spread.createGrid(52,13,800,20),run=spread.simulate({grid,fuel:uniform(grid,1),ignition:[centre(grid)],hours:[hour(8,270),hour(8,270)],horizonMin:90});
  const line=spread.timeline(run.arrival);
  assert.equal(line.cells.length,[...run.arrival].filter(v=>v<Infinity).length);
  assert.ok(line.times.every((v,k)=>k===0||v>=line.times[k-1])&&line.cells[0]===centre(grid));
  const [from,to]=spread.burning(line,60,10),expected=[...run.arrival].filter(v=>v>=50&&v<=60).length;
  assert.equal(to-from,expected);assert.ok(expected>3);
  for(let k=from;k<to;k++)assert.ok(run.arrival[line.cells[k]]>=50&&run.arrival[line.cells[k]]<=60);
  // At the start only the ignition burns; before it nothing does; an unburned landscape has no timeline.
  assert.deepEqual(spread.burning(line,0,10),[0,1]);
  assert.deepEqual(spread.burning(line,-5,2),[0,0]);
  assert.equal(spread.timeline(new Float64Array(9).fill(Infinity)).cells.length,0);
});

test('behaviour at the front follows the local front speed: head, flank and rear differ',()=>{
  const grid=spread.createGrid(52,13,1500,20),bed=fire.fuelBed(1,dry),mid=(grid.nx-1)/2;
  const input={grid,fuel:uniform(grid,1),ignition:[centre(grid)],hours:[hour(25,270),hour(25,270)],horizonMin:45};
  const run=spread.simulate(input),at=spread.behaviour(input,run.arrival);
  const head=fire.spreadVector(bed,fire.wind20ft(25)*fire.windAdjustment(bed,.2),Math.PI/2,0,0),ros=head.ros/fire.FT_PER_M;
  const burned=k=>run.arrival[k]<=45,east=Array.from({length:grid.nx},(_,i)=>i).findLast(i=>burned(cellOf(grid,i,mid))),north=Array.from({length:grid.ny},(_,j)=>j).findLast(j=>burned(cellOf(grid,mid,j)));
  const tip=cellOf(grid,east-2,mid),flank=cellOf(grid,mid,north-1);
  assert.ok(Math.abs(at.rate[tip]/ros-1)<.05,`head ${at.rate[tip]} vs ${ros} m/min`);
  assert.ok(Math.abs(at.flame[tip]/fire.intensity(bed,head.ros).flameM-1)<.05);
  assert.equal(at.klass[tip],2);assert.equal(fire.suppressionClass(at.flame[tip]),2);
  // The flank moves at roughly the analytical flanking rate and stays in the lowest class.
  const sideways=fire.directional(ros,head.eccentricity,Math.PI/2);
  assert.ok(at.rate[flank]>.5*sideways&&at.rate[flank]<1.5*sideways,`flank ${at.rate[flank]} vs ${sideways} m/min`);
  assert.ok(at.flame[flank]<.5*at.flame[tip]);assert.equal(at.klass[flank],1);
  // No cell moves faster than the head, cells never reached carry no class, and crown fire is flagged as class 4.
  assert.ok(at.rate.every(v=>v<=ros*1.001));
  assert.equal(at.klass[cellOf(grid,2,2)],0);assert.equal(at.rate[cellOf(grid,2,2)],0);
  const pine={...input,fuel:uniform(grid,10),hours:[hour(45,270),hour(45,270)],crown:{models:[10],canopyBaseM:2,foliarMoisture:100},shelteredFactor:.3};
  const crownRun=spread.simulate(pine),crownAt=spread.behaviour(pine,crownRun.arrival);
  assert.ok(crownRun.crownFire);
  const reached=[...crownRun.arrival.keys()].filter(k=>crownRun.arrival[k]<=45);
  assert.ok(reached.some(k=>crownAt.crowned[k]===1&&crownAt.klass[k]===4)&&reached.some(k=>!crownAt.crowned[k]));
});

test('the operations picture colours the active edge by attack class and the profile measures it',()=>{
  const grid=spread.createGrid(52,13,600,10),mid=(grid.nx-1)/2,bed=fire.fuelBed(1,dry),radius=bed.r0/fire.FT_PER_M*60;
  const fuel=uniform(grid,1);
  // A pond east of the ignition: the fire stops there, so that edge is not part of the active front.
  for(let j=mid-12;j<=mid+12;j++)for(let i=mid+4;i<=mid+40;i++)fuel[cellOf(grid,i,j)]=0;
  const input={grid,fuel,ignition:[centre(grid)],hours:[hour(0,270),hour(0,270)],horizonMin:60};
  const run=spread.simulate(input),at=spread.behaviour(input,run.arrival);
  const [early,late]=spread.frontProfile(grid,run.arrival,at,[20,60]);
  const open=spread.frontProfile(grid,spread.simulate({...input,fuel:uniform(grid,1)}).arrival,spread.behaviour({...input,fuel:uniform(grid,1)},spread.simulate({...input,fuel:uniform(grid,1)}).arrival),[60])[0];
  assert.ok(Math.abs(open.totalM/(2*Math.PI*radius)-1)<.1,`edge ${open.totalM} m vs circle ${2*Math.PI*radius} m`);
  assert.ok(late.totalM<.9*open.totalM&&late.totalM>early.totalM,'the edge along the pond does not count');
  assert.equal(late.lengthM[1],late.totalM);assert.ok(Math.abs(late.headRate-bed.r0/fire.FT_PER_M)<.05);
  assert.equal(spread.frontProfile(grid,run.arrival,at,[-1])[0].totalM,0);
  const size=2*grid.nx,style={bandM:30,classes:[[0,0,0,0],[255,230,92,1],[255,150,40,1]],burned:[38,32,30,.5],casing:[20,20,20,.6],casingM:6};
  const pixels=spread.paintFront(grid,run.arrival,at,60,size,style),pick=(i,j)=>{const k=((size-1-(2*j+1))*size+2*i+1)*4;return [...pixels.slice(k,k+4)];};
  const west=Array.from({length:grid.nx},(_,i)=>i).find(i=>run.arrival[cellOf(grid,i,mid)]<=60);
  assert.deepEqual(pick(west+1,mid),[255,230,92,255]);      // active edge, class 1
  const rim=pick(west,mid)[3]+pick(west-1,mid)[3];assert.ok(rim>0,'the edge is blended, with a dark outline ahead of it');
  assert.deepEqual(pick(mid-2,mid),[38,32,30,128]);          // burned behind the edge
  assert.equal(pick(west-4,mid)[3],0);                       // not reached
  assert.deepEqual(pick(mid+3,mid).slice(0,3),[38,32,30]);   // stopped at the pond: burned, not an active edge
  assert.equal(pick(mid+20,mid)[3],0);                       // the pond itself stays clear
  // A window shows part of the grid: at the same scale the same cells get the same colours.
  const part=[west-4.5,mid-20.5,west+35.5,mid+19.5],zoomed=spread.paintFront(grid,run.arrival,at,60,80,{...style,window:part});
  const inWindow=(i,j)=>{const k=((79-(2*(j-part[1]-.5)+1))*80+2*(i-part[0]-.5)+1)*4;return [...zoomed.slice(k,k+4)];};
  for(const [i,j] of [[west+1,mid],[mid-2,mid],[west,mid],[mid+3,mid],[mid,mid+5]])assert.deepEqual(inWindow(i,j),pick(i,j));
  // The window of reached cells keeps a margin, stays inside the grid and is never a thin sliver.
  const reached=[...run.arrival.keys()].filter(k=>run.arrival[k]<=60),columns=reached.map(k=>k%grid.nx),rows=reached.map(k=>(k-k%grid.nx)/grid.nx);
  const tight=spread.reachedWindow(grid,run.arrival,60,3,0);
  assert.deepEqual(tight,[Math.min(...columns)-3.5,Math.min(...rows)-3.5,Math.max(...columns)+3.5,Math.max(...rows)+3.5]);
  const wide=spread.reachedWindow(grid,run.arrival,60,3,1);
  assert.ok(Math.abs((wide[2]-wide[0])-(wide[3]-wide[1]))<1e-9&&wide[0]<=tight[0]&&wide[2]>=tight[2]&&wide[1]===tight[1],String(wide));
  const whole=spread.reachedWindow(grid,run.arrival,60,500,0);assert.deepEqual(whole,[-.5,-.5,grid.nx-.5,grid.ny-.5]);
  assert.deepEqual(spread.reachedWindow(grid,new Float64Array(grid.size).fill(Infinity),60),[-.5,-.5,grid.nx-.5,grid.ny-.5]);
  assert.deepEqual([...spread.paintFront(grid,run.arrival,at,60,size,{...style,window:[-.5,-.5,grid.nx-.5,grid.ny-.5]})],[...pixels]);
  const reused=spread.paintFront(grid,run.arrival,at,30,size,{...style,classes:[[9,9,9,1]]},pixels);
  assert.equal(reused,pixels);assert.ok(reused.some((v,k)=>k%4===0&&v===9));
});

test('the earliest arrival along a road gives the time and the place where the fire reaches it',()=>{
  const grid=spread.createGrid(52,13,800,20),run=spread.simulate({grid,fuel:uniform(grid,1),ignition:[centre(grid)],hours:[hour(10,270),hour(10,270)],horizonMin:90});
  const mid=(grid.nx-1)/2,[lon]=grid.lonLat(mid+15,mid),[,south]=grid.lonLat(mid,2),[,north]=grid.lonLat(mid,grid.ny-3);
  const hit=spread.earliestAlong(grid,run.arrival,[[[lon,south],[lon,north]]]);
  assert.ok(Math.abs(hit.minutes-run.arrival[cellOf(grid,mid+15,mid)])<1e-9);
  assert.ok(Math.abs(grid.row(hit.where[1])-mid)<=1&&Math.abs(grid.col(hit.where[0])-(mid+15))<1e-6);
  const [far]=grid.lonLat(grid.nx+50,mid);
  assert.deepEqual(spread.earliestAlong(grid,run.arrival,[[[far,south],[far,north]]]),{minutes:Infinity,where:null});
});

test('display helpers: the colour ramp follows its stops and ring smoothing rounds grid steps',()=>{
  const ramp=spread.colourRamp([[-1,0,0,0,0],[0,200,100,0,1],[3,0,0,0,.5]]);
  assert.equal(ramp.first,-1);assert.equal(ramp.span,4);assert.equal(ramp.colours.length,1024);
  assert.deepEqual([...ramp.colours.slice(0,4)],[0,0,0,0]);assert.deepEqual([...ramp.colours.slice(1020)],[0,0,0,128]);
  const quarter=Math.round(255/4)*4;assert.ok(Math.abs(ramp.colours[quarter]-200)<=4&&ramp.colours[quarter+3]>=250);
  // A staircase ring becomes smooth: no turn sharper than a few degrees remains, the ring stays closed and near its place.
  const stairs=[[0,0]];for(const [first,second] of [[[1,0],[0,1]],[[0,1],[-1,0]],[[-1,0],[0,-1]],[[0,-1],[1,0]]])for(let k=0;k<12;k++)for(const [dx,dy] of [first,second]){const last=stairs.at(-1);stairs.push([last[0]+dx,last[1]+dy]);}
  assert.deepEqual(stairs.at(-1),[0,0]);assert.equal(stairs.length,97);
  const round=spread.smoothRing(stairs,4),turn=(ring,k)=>{const n=ring.length-1,a=ring[(k+n-1)%n],b=ring[k],c=ring[(k+1)%n];let d=Math.atan2(c[1]-b[1],c[0]-b[0])-Math.atan2(b[1]-a[1],b[0]-a[0]);d=Math.abs((d+3*Math.PI)%(2*Math.PI)-Math.PI);return d*180/Math.PI;};
  const sharp=ring=>Array.from({length:ring.length-1},(_,k)=>turn(ring,k)).filter(d=>d>60).length;
  assert.equal(round.length,stairs.length);assert.deepEqual(round[0],round.at(-1));
  assert.ok(sharp(stairs)>=90&&sharp(round)===0,`${sharp(stairs)} sharp turns before, ${sharp(round)} after`);
  assert.ok(round.every((p,k)=>Math.hypot(p[0]-stairs[k][0],p[1]-stairs[k][1])<1.5));
  const small=[[0,0],[1,0],[1,1],[0,1],[0,0]];assert.equal(spread.smoothRing(small),small);
});
