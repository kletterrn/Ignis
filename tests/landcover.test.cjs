const {test}=require('node:test');
const assert=require('node:assert/strict');
const cover=require('../static/landcover.js');
const spread=require('../static/spread.js');

// Minimal Mapbox Vector Tile writer for fixtures (protobuf varints and length-delimited fields).
const varint=value=>{const out=[];do{let byte=value%128;value=Math.floor(value/128);if(value)byte|=128;out.push(byte);}while(value);return out;};
const field=(number,bytes)=>[...varint(number*8+2),...varint(bytes.length),...bytes];
const scalar=(number,value)=>[...varint(number*8),...varint(value)];
const utf8=value=>[...new TextEncoder().encode(value)];
const zigzag=value=>value<0?-2*value-1:2*value;
function ring(points,close=true){
  const out=[9,zigzag(points[0][0]),zigzag(points[0][1]),(points.length-1)*8+2];
  for(let k=1;k<points.length;k++)out.push(zigzag(points[k][0]-points[k-1][0]),zigzag(points[k][1]-points[k-1][1]));
  if(close)out.push(15);
  return {commands:out};
}
function geometry(rings,type){
  if(type===1)return [9,zigzag(rings[0][0][0]),zigzag(rings[0][0][1])];
  let cursor=[0,0];const out=[];
  // Coordinates are deltas from the previous ring's last vertex.
  for(const points of rings){out.push(...ring(points.map(p=>[p[0]-cursor[0],p[1]-cursor[1]]),type===3).commands);cursor=points.at(-1);}
  return out;
}
function layer(name,features){
  const keys=[],values=[];
  const index=(list,value)=>{let at=list.indexOf(value);if(at<0){list.push(value);at=list.length-1;}return at;};
  const encoded=features.map(f=>{const tags=Object.entries(f.properties).flatMap(([key,value])=>[index(keys,key),index(values,value)]);
    return field(2,[...field(2,tags.flatMap(varint)),...scalar(3,f.type),...field(4,geometry(f.rings,f.type).flatMap(varint))]);});
  return field(3,[...scalar(15,2),...field(1,utf8(name)),...encoded.flat(),...keys.flatMap(key=>field(3,utf8(key))),...values.flatMap(value=>field(4,field(1,utf8(value)))),...scalar(5,4096)]);
}
const square=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const tile=Uint8Array.from([
  ...layer('landcover',[{type:3,properties:{class:'wood',subclass:'forest'},rings:[square(0,0,4096,4096),square(1024,1024,2048,2048)]},{type:3,properties:{class:'farmland',subclass:'farmland'},rings:[square(3000,3000,4000,4000)]}]),
  ...layer('water',[{type:3,properties:{class:'lake'},rings:[square(2560,512,3072,1024)]}]),
  ...layer('place',[{type:1,properties:{class:'village',name:'Beispieldorf'},rings:[[[2048,3072]]]},{type:1,properties:{class:'locality',name:'Flur'},rings:[[[100,100]]]},{type:1,properties:{class:'town',name:'Pufferstadt'},rings:[[[-40,100]]]}]),
  ...layer('building',[{type:3,properties:{},rings:[square(1,1,5,5)]}]),
  ...layer('transportation',[{type:2,properties:{class:'rail'},rings:[[[0,500],[4096,500]]]},{type:2,properties:{class:'primary'},rings:[[[0,2048],[4096,2048]]]}]),
  ...layer('transportation_name',[{type:2,properties:{class:'primary',ref:'B 102',name:'Hauptstra\u00dfe'},rings:[[[0,2048],[2048,2048],[4096,2048]]]},{type:2,properties:{class:'tertiary',name:'Dorfstra\u00dfe'},rings:[[[0,100],[100,100]]]},{type:2,properties:{class:'minor',name:'Waldweg',ref:'W 1'},rings:[[[0,300],[100,300]]]}])
]);

test('vector tile reader decodes layers, properties and closed polygon rings',()=>{
  const layers=cover.decodeTile(tile);
  assert.deepEqual(Object.keys(layers).sort(),['building','landcover','place','transportation','transportation_name','water']);
  assert.deepEqual(layers.transportation_name.features[0].lines,[[[0,2048],[2048,2048],[4096,2048]]]);
  const forest=layers.landcover.features[0];
  assert.equal(layers.landcover.extent,4096);assert.equal(forest.type,3);
  assert.deepEqual(forest.properties,{class:'wood',subclass:'forest'});
  assert.equal(forest.lines.length,2);
  assert.deepEqual(forest.lines[0],[[0,0],[4096,0],[4096,4096],[0,4096],[0,0]]);
  assert.deepEqual(forest.lines[1][0],[1024,1024]);assert.deepEqual(forest.lines[1].at(-1),[1024,1024]);
  assert.deepEqual(layers.place.features[0].lines,[[[2048,3072]]]);
  assert.deepEqual(Object.keys(cover.decodeTile(tile,['water'])),['water']);
  assert.throws(()=>cover.decodeTile(tile.subarray(0,tile.length-7)));
});

test('land cover classes follow the documented mapping and paint order',()=>{
  assert.deepEqual(cover.classify('landcover',{class:'wood'}),[5,3]);
  assert.deepEqual(cover.classify('landcover',{class:'grass',subclass:'heath'}),[3,2]);
  assert.deepEqual(cover.classify('landcover',{class:'grass',subclass:'meadow'}),[1,1]);
  assert.deepEqual(cover.classify('landcover',{class:'farmland',subclass:'farmland'}),[2,1]);
  assert.deepEqual(cover.classify('landcover',{class:'farmland',subclass:'vineyard'}),[1,1]);
  assert.deepEqual(cover.classify('landcover',{class:'wetland',subclass:'bog'}),[6,2]);
  assert.deepEqual(cover.classify('landcover',{class:'wetland',subclass:'wetland'}),[6,2]);
  assert.deepEqual(cover.classify('landcover',{class:'wetland',subclass:'tidalflat'}),[0,2]);
  assert.deepEqual(cover.classify('landuse',{class:'residential'}),[0,4]);
  // Military training areas keep their mapped vegetation: they are frequent fire sites.
  assert.equal(cover.classify('landuse',{class:'military'}),null);
  assert.deepEqual(cover.classify('water',{class:'river'}),[0,5]);
  assert.equal(cover.classify('building',{}),null);
});

test('tile cover is georeferenced and rasterizes with holes, water on top and named places',()=>{
  const zoom=13,[fx,fy]=cover.tileXY(12.905,52.045,zoom),x=Math.floor(fx),y=Math.floor(fy);
  const [west,north]=cover.lonLat(x,y,zoom),[east,south]=cover.lonLat(x+1,y+1,zoom);
  assert.ok(west<12.905&&east>12.905&&south<52.045&&north>52.045);
  const data=cover.tileCover(tile,zoom,x,y);
  assert.equal(data.areas.length,3);
  assert.deepEqual(data.places.map(p=>[p.name,p.kind]),[['Beispieldorf','village']]);
  // Numbered main roads and railways are kept as lines; unnumbered local roads and minor ways are not.
  assert.deepEqual(data.routes.map(r=>[r.name,r.kind,r.lines[0].length]).sort(),[['B 102','road',3],['Bahnstrecke','rail',2]]);
  const road=data.routes.find(r=>r.kind==='road').lines[0];
  assert.ok(Math.abs(road[0][0]-west)<1e-9&&Math.abs(road[2][0]-east)<1e-9&&Math.abs(road[1][1]-cover.lonLat(x,y+.5,zoom)[1])<1e-9);
  assert.ok(Math.abs(data.places[0].lon-(west+east)/2)<1e-9&&data.places[0].lat<(south+north)/2);
  const grid=spread.createGrid((south+north)/2,(west+east)/2,1200,30),classes=new Uint8Array(grid.size).fill(1);
  for(const area of data.areas.sort((a,b)=>a.rank-b.rank))spread.rasterize(grid,classes,area.lines,area.cover);
  const at=(u,v)=>classes[Math.round(grid.row(north+(south-north)*v))*grid.nx+Math.round(grid.col(west+(east-west)*u))];
  assert.equal(at(.5,.6),5);   // forest
  assert.equal(at(.375,.375),1); // hole in the forest keeps the default
  assert.equal(at(.6875,.1875),0); // lake painted over forest
  assert.equal(at(.85,.85),5);  // forest is painted after arable land where both are mapped
  const range=cover.tileRange([west+1e-6,south+1e-6,east-1e-6,north-1e-6]);
  assert.equal(range.zoom,14);assert.equal((range.x1-range.x0+1)*(range.y1-range.y0+1),4);
  assert.ok(cover.tileRange([5.8,47.2,15.1,55.1]).zoom<8);
});
