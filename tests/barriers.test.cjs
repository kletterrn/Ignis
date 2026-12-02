const {test}=require('node:test');
const assert=require('node:assert/strict');
const fire=require('../static/firemodel.js');
const spread=require('../static/spread.js');
const cover=require('../static/landcover.js');
const scenarios=require('../static/scenarios.js');
const dry={d1:6,d10:7,d100:8,herb:90,woody:100};
const hour=(wind,windFrom,extra={})=>({wind,windFrom,moisture:dry,...extra});
const uniform=(grid,model)=>new Uint8Array(grid.size).fill(model);
const cellOf=(grid,i,j)=>j*grid.nx+i;
// A north-south line through the grid at column `col` (cell coordinates), as lon/lat.
const meridian=(grid,col)=>[[grid.lonLat(col,-1)[0],grid.lonLat(col,-1)[1]],[grid.lonLat(col,grid.ny)[0],grid.lonLat(col,grid.ny)[1]]];
const reachedEast=(grid,run,col,minutes)=>{let count=0;for(let j=0;j<grid.ny;j++)for(let i=Math.ceil(col);i<grid.nx;i++)if(run.arrival[cellOf(grid,i,j)]<=minutes)count++;return count;};

test('maximum spotting distance follows Albini (1983) and Chase (1984) as in BehavePlus',()=>{
  // Worked by hand in the model's imperial units: 2 m flames, 30 km/h at 10 m, 15 m trees downwind.
  const windMph=30*0.621371192/1.15, flameFt=2*3.280839895;
  const f=322*Math.pow(.474*windMph,-1.01), byram=Math.pow(flameFt/.45,1/.46), lofted=1.055*Math.sqrt(f*byram), coverFt=15*3.280839895;
  const flatMiles=.000718*windMph*Math.sqrt(coverFt)*(.362+Math.sqrt(lofted/coverFt)/2*Math.log(lofted/coverFt));
  const driftMiles=.000278*windMph*Math.pow(lofted,.643), expected=(flatMiles+driftMiles)*1609.344;
  const distance=fire.spotDistance(2,fire.wind20ft(30),15);
  assert.ok(Math.abs(distance-expected)<1e-6,`${distance} vs ${expected}`);
  assert.ok(distance>150&&distance<600,`plausible range, got ${distance} m`);
  // More wind, longer flames: farther. No wind or no flame: no spotting.
  assert.ok(fire.spotDistance(2,fire.wind20ft(50),15)>distance&&fire.spotDistance(4,fire.wind20ft(30),15)>distance);
  assert.equal(fire.spotDistance(0,fire.wind20ft(30),15),0);assert.equal(fire.spotDistance(2,0,15),0);
  // Open land downwind uses the critical cover height of the model, never a negative distance.
  assert.ok(fire.spotDistance(1,fire.wind20ft(20),0)>=0);
});

test('vector tiles yield roads, railways and watercourses as barriers with assumed widths; tunnels do not count',()=>{
  const varint=value=>{const out=[];do{let byte=value%128;value=Math.floor(value/128);if(value)byte|=128;out.push(byte);}while(value);return out;};
  const field=(number,bytes)=>[...varint(number*8+2),...varint(bytes.length),...bytes],scalar=(number,value)=>[...varint(number*8),...varint(value)],utf8=value=>[...new TextEncoder().encode(value)],zigzag=value=>value<0?-2*value-1:2*value;
  const line=points=>[9,zigzag(points[0][0]),zigzag(points[0][1]),(points.length-1)*8+2,...points.slice(1).flatMap((p,k)=>[zigzag(p[0]-points[k][0]),zigzag(p[1]-points[k][1])])];
  const layer=(name,features)=>{const keys=[],values=[],index=(list,value)=>{let at=list.indexOf(value);if(at<0){list.push(value);at=list.length-1;}return at;};
    const encoded=features.map(f=>field(2,[...field(2,Object.entries(f.properties).flatMap(([k,v])=>[index(keys,k),index(values,v)]).flatMap(varint)),...scalar(3,2),...field(4,line(f.points).flatMap(varint))]));
    return field(3,[...scalar(15,2),...field(1,utf8(name)),...encoded.flat(),...keys.flatMap(k=>field(3,utf8(k))),...values.flatMap(v=>field(4,field(1,utf8(v)))),...scalar(5,4096)]);};
  const tile=Uint8Array.from([
    ...layer('transportation',[{properties:{class:'motorway'},points:[[0,100],[4096,100]]},{properties:{class:'track'},points:[[0,200],[4096,200]]},{properties:{class:'primary',brunnel:'tunnel'},points:[[0,300],[4096,300]]},{properties:{class:'rail',subclass:'tram'},points:[[0,400],[4096,400]]},{properties:{class:'rail'},points:[[0,500],[4096,500]]},{properties:{class:'path'},points:[[0,600],[4096,600]]}]),
    ...layer('waterway',[{properties:{class:'river'},points:[[100,0],[100,4096]]},{properties:{class:'stream',brunnel:'tunnel'},points:[[200,0],[200,4096]]},{properties:{class:'ditch'},points:[[300,0],[300,4096]]}])
  ]);
  const data=cover.tileCover(tile,14,8800,5400);
  assert.deepEqual(data.barriers.map(b=>[b.kind,b.widthM]).sort(),[['ditch',1.5],['motorway',25],['rail',8],['river',15],['track',3]]);
  assert.ok(data.barriers.every(b=>b.lines[0].length===2&&b.lines[0].every(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]))));
  assert.equal(cover.tileSetDate('https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf'),'2026-11-22');
  assert.equal(cover.tileSetDate('https://example.org/tiles'),null);
});

test('segment crossing is found through the barrier index, including knight moves',()=>{
  assert.ok(spread.intersects(0,0,2,1,1,-1,1,3));assert.ok(!spread.intersects(0,0,1,0,2,-1,2,1));assert.ok(!spread.intersects(0,0,1,0,0,1,1,1));
  const grid=spread.createGrid(52,13,500,20),index=spread.barrierIndex(grid,[{widthM:10,lines:[meridian(grid,10.5)]},{widthM:0,lines:[meridian(grid,15.5)]}]);
  assert.equal(index.count,1,'a barrier without width is ignored');
  assert.equal(index.crossing(10,5,11,5),10);assert.equal(index.crossing(9,5,11,6),10);assert.equal(index.crossing(10,5,10,6),0);assert.equal(index.crossing(14,5,16,5),0);
  assert.ok(index.near[cellOf(grid,12,5)]&&!index.near[cellOf(grid,20,5)]);
});

test('a barrier stops a fire whose flames are shorter than its width, and a wider fire crosses',()=>{
  const grid=spread.createGrid(52,13,600,20),mid=(grid.nx-1)/2,col=mid+6.5,ignition=[cellOf(grid,mid,mid)];
  const run=width=>spread.simulate({grid,fuel:uniform(grid,1),ignition,hours:[hour(20,270)],horizonMin:60,barriers:spread.barrierIndex(grid,[{widthM:width,lines:[meridian(grid,col)]}])});
  const head=fire.intensity(fire.fuelBed(1,dry),fire.spreadVector(fire.fuelBed(1,dry),fire.wind20ft(20)*fire.windAdjustment(fire.fuelBed(1,dry),.2),0,0,0).ros).flameM;
  const free=spread.simulate({grid,fuel:uniform(grid,1),ignition,hours:[hour(20,270)],horizonMin:60});
  assert.ok(reachedEast(grid,free,col,60)>50,'without a barrier the fire runs east');
  const wide=run(head*2);
  assert.equal(reachedEast(grid,wide,col,60),0,`a ${(head*2).toFixed(1)} m barrier holds ${head.toFixed(1)} m flames`);
  assert.ok(wide.held>0&&wide.arrival[cellOf(grid,mid+6,mid)]<60,'the fire reaches the barrier');
  const narrow=run(head/3);
  assert.ok(reachedEast(grid,narrow,col,60)>.8*reachedEast(grid,free,col,60),'a narrow barrier is crossed at the head');
  // The flanks burn with shorter flames: a barrier along the direction of spread holds them.
  const along=[[grid.lonLat(-1,mid+4.5)[0],grid.lonLat(-1,mid+4.5)[1]],[grid.lonLat(grid.nx,mid+4.5)[0],grid.lonLat(grid.nx,mid+4.5)[1]]];
  const flank=spread.simulate({grid,fuel:uniform(grid,1),ignition,hours:[hour(20,270)],horizonMin:60,barriers:spread.barrierIndex(grid,[{widthM:head/2,lines:[along]}])});
  let north=0;for(let j=mid+5;j<grid.ny;j++)for(let i=0;i<grid.nx;i++)if(flank.arrival[cellOf(grid,i,j)]<=60)north++;
  let freeNorth=0;for(let j=mid+5;j<grid.ny;j++)for(let i=0;i<grid.nx;i++)if(free.arrival[cellOf(grid,i,j)]<=60)freeNorth++;
  assert.ok(freeNorth>0&&north<freeNorth/4,`flank held: ${north} cells north against ${freeNorth}`);
});

test('spotting carries the fire across a gap within the spotting distance, not across a wider one',()=>{
  const grid=spread.createGrid(52,13,1500,20),mid=(grid.nx-1)/2,ignition=[cellOf(grid,mid-20,mid)],fuel=uniform(grid,2);
  const gap=(width)=>{const out=Uint8Array.from(fuel);for(let j=0;j<grid.ny;j++)for(let i=mid;i<mid+width;i++)out[cellOf(grid,i,j)]=0;return out;};
  const hours=Array(4).fill(hour(35,270)),bed=fire.fuelBed(2,dry),head=fire.spreadVector(bed,fire.wind20ft(35)*fire.windAdjustment(bed,.2),0,0,0).ros;
  const reach=fire.spotDistance(fire.intensity(bed,head).flameM,fire.wind20ft(35),15);
  const narrow=Math.max(2,Math.floor(reach/grid.cell/3)),wide=Math.ceil(reach/grid.cell)+4;
  const spotting={coverHeightM:{2:15},delayMin:10};
  const across=spread.simulate({grid,fuel:gap(narrow),ignition,hours,horizonMin:180,spotting});
  assert.ok(across.spots>0&&reachedEast(grid,across,mid+narrow,180)>0,`spots across a ${narrow * grid.cell} m gap (reach ${reach.toFixed(0)} m)`);
  assert.equal(reachedEast(grid,spread.simulate({grid,fuel:gap(narrow),ignition,hours,horizonMin:180}),mid+narrow,180),0,'without spotting the gap holds');
  assert.equal(reachedEast(grid,spread.simulate({grid,fuel:gap(wide),ignition,hours,horizonMin:180,spotting}),mid+wide,180),0,'a gap wider than the spotting distance holds');
  // A spot fire starts after the front reaches the gap, by at least the stated delay.
  const first=across.spotCells.reduce((best,item)=>item.minutes<best.minutes?item:best);
  assert.ok(first.minutes>=across.arrival[first.from]+10);
});

test('drawn containment lines act as barriers in the shared scenario run',async()=>{
  const start=Date.parse('2020-07-01T12:00:00Z'),series=Array.from({length:96},(_,k)=>({time:start+(k-72)*3600000,wind:12,windFrom:270,gust:20,temp:24,humidity:45,rain:0}));
  const origin={lon:13,lat:52,radiusM:30},hours={base:scenarios.scenarioHours(series,start,3,scenarios.BASE)};
  const context=lines=>({origin,hours,horizonMin:180,forest:5,crops:true,fuel:1,lines,loadCover:async()=>{throw new Error('not used');},loadElevation:async grid=>new Float32Array(grid.size)});
  const free=await scenarios.scenarioRun(context([]),scenarios.BASE);
  const east=free.grid.lonLat((free.grid.nx-1)/2+8,0)[0],line=[{widthM:30,lines:[[[east,51.9],[east,52.1]]]}];
  const held=await scenarios.scenarioRun(context(line),scenarios.BASE);
  const beyond=run=>{let count=0;for(let k=0;k<run.arrival.length;k++){const i=k%run.grid.nx,j=(k-i)/run.grid.nx;if(run.arrival[k]<=180&&run.grid.lonLat(i,j)[0]>east)count++;}return count;};
  assert.ok(beyond(free)>0&&beyond(held)===0&&held.lineCount===1&&held.held>0,`free ${beyond(free)}, held ${beyond(held)}`);
});

test('forest type is read from the CORINE legend colours, with unknown pixels left to the user choice',()=>{
  assert.equal(cover.forestTypeOf(2,197,0),4);assert.equal(cover.forestTypeOf(0,141,111),5);assert.equal(cover.forestTypeOf(1,141,0),5);
  assert.equal(cover.forestTypeOf(4,195,3),4,'small rendering differences are tolerated');
  assert.equal(cover.forestTypeOf(254,252,141),0);assert.equal(cover.forestTypeOf(115,178,115),0);
  const grid=spread.createGrid(52,13,500,50),size=40,pixels=new Uint8Array(size*size*4);
  // West half broadleaf, east half conifer, a transparent column in the middle (no data).
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const k=(y*size+x)*4,colour=x<size/2?[2,197,0]:[0,141,111];pixels.set([...colour,x===size/2?0:255],k);}
  const types=cover.forestTypeGrid(grid,pixels,size);
  assert.equal(types[cellOf(grid,1,5)],4);assert.equal(types[cellOf(grid,grid.nx-2,5)],5);
  const url=cover.forestTypeUrl(grid,256),[west,south,east,north]=grid.bounds();
  assert.ok(url.startsWith(cover.FOREST_WMS+'?')&&url.includes('CRS=EPSG:4326')&&url.includes('BBOX='+[south,west,north,east].map(v=>v.toFixed(6)).join(','))&&url.includes('WIDTH=256'));
});
