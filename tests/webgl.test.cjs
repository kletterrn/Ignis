// The WebGL fire picture (static/firepicture.js) against the processor-painted picture (static/spread.js):
// both drawn from the same synthetic run in headless Chrome with software rendering (SwiftShader).
// Skipped when no Chrome or Chromium is installed; CHROME_PATH names one explicitly.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn,execFileSync}=require('node:child_process'),{pathToFileURL}=require('node:url');

function findChrome(){
  const candidates=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
  for(const name of ['google-chrome','google-chrome-stable','chromium','chromium-browser'])try{candidates.push(execFileSync('which',[name],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim());}catch{/* not installed */}
  return candidates.find(file=>file&&fs.existsSync(file))||null;
}
const chrome=findChrome();

// The page: a 200 m-cell fire in uniform grass under steady wind, its behaviour at the front, and both
// pictures at 256 px over the reached window in each display mode.
const page=root=>`<!doctype html><meta charset="utf-8"><body><script src="${root}/static/firemodel.js"></script><script src="${root}/static/spread.js"></script><script src="${root}/static/firepicture.js"></script><script>
(function(){
  const fire=IgnisFireModel,spread=IgnisSpread,pictureApi=IgnisFirePicture,size=256,dry={d1:6,d10:7,d100:8,herb:90,woody:100};
  const grid=spread.createGrid(52,13,3000,50),fuel=new Uint8Array(grid.size).fill(1);
  for(let j=0;j<grid.ny;j++)for(let i=70;i<74;i++)if(j>40&&j<80)fuel[j*grid.nx+i]=0; // a lake the fire must go round
  const hours=[{wind:20,windFrom:250,moisture:dry},{wind:25,windFrom:270,moisture:dry},{wind:25,windFrom:270,moisture:dry}];
  const input={grid,fuel,ignition:[Math.floor(grid.size/2)],hours,horizonMin:120,shelteredFactor:.2};
  const run=spread.simulate(input),front=spread.behaviour(input,run.arrival),window_=spread.reachedWindow(grid,run.arrival,120);
  const data={grid,arrival:run.arrival,front,window:window_,glow:15};
  const ops={classes:[[255,230,92,.96],[255,230,92,.96],[255,150,40,.96],[226,52,40,.96],[150,28,150,.96]],burned:[38,32,30,.46],casing:[20,20,20,.65]};
  const stops=[[-.15,255,236,160,0],[0,255,246,205,.96],[.22,255,205,70,.96],[.55,245,105,22,.92],[1,158,34,16,.85],[3,36,23,20,.6]];
  const gpu=pictureApi.create(size);
  if(!gpu){window.__result={error:'no WebGL 2'};return;}
  const compare=(a,b)=>{let union=0,both=0,colour=0,count=0;for(let k=0;k<size*size;k++){const p=a[k*4+3]>40,q=b[k*4+3]>40;if(p||q)union++;if(p&&q){both++;if(a[k*4+3]>200&&b[k*4+3]>200){colour+=(Math.abs(a[k*4]-b[k*4])+Math.abs(a[k*4+1]-b[k*4+1])+Math.abs(a[k*4+2]-b[k*4+2]))/3;count++;}}}return {iou:union?both/union:1,colourDiff:count?colour/count:0,opaque:count,covered:union};};
  // The shader returns premultiplied colour; un-premultiply for comparison with the 2D picture.
  const straight=raw=>{for(let k=0;k<raw.length;k+=4){const a=raw[k+3];if(a){raw[k]=Math.min(255,raw[k]*255/a);raw[k+1]=Math.min(255,raw[k+1]*255/a);raw[k+2]=Math.min(255,raw[k+2]*255/a);}}return raw;};
  const result={};
  for(const minutes of [45,120]){
    pictureApi.draw(gpu,data,{mode:'ops',minutes,style:ops,bandM:1.7*grid.cell,casingM:.45*grid.cell});
    const a=straight(pictureApi.pixels(gpu)),b=spread.paintFront(grid,run.arrival,front,minutes,size,{...ops,window:window_,bandM:1.7*grid.cell,casingM:.7*grid.cell});
    result['ops'+minutes]=compare(a,b);
    pictureApi.draw(gpu,data,{mode:'picture',minutes,stops,stopsKey:'base',colourRamp:spread.colourRamp});
    const c=straight(pictureApi.pixels(gpu)),d=spread.paint(grid,run.arrival,minutes,size,{glow:15,stops,window:window_});
    result['picture'+minutes]=compare(c,d);
  }
  pictureApi.draw(gpu,null,{});
  result.cleared=pictureApi.pixels(gpu).every((value,k)=>k%4!==3||value===0);
  window.__result=result;
})();
</script>`;

async function evaluate(port,url,expression){
  const targets=await fetch(`http://127.0.0.1:${port}/json/list`).then(response=>response.json()),target=targets.find(item=>item.type==='page');
  const socket=new WebSocket(target.webSocketDebuggerUrl);let id=0;const pending=new Map();
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  socket.onmessage=event=>{const message=JSON.parse(event.data);if(pending.has(message.id)){pending.get(message.id)(message);pending.delete(message.id);}};
  const send=(method,params={})=>new Promise(resolve=>{const key=++id;pending.set(key,resolve);socket.send(JSON.stringify({id:key,method,params}));});
  await send('Page.navigate',{url});
  for(let k=0;k<100;k++){
    await new Promise(resolve=>setTimeout(resolve,200));
    const reply=await send('Runtime.evaluate',{expression,returnByValue:true});
    const value=reply.result?.result?.value;
    if(value){socket.close();return JSON.parse(value);}
  }
  socket.close();throw new Error('The test page did not finish');
}

test('the WebGL fire picture matches the processor-painted picture in both displays',{skip:chrome?false:'no Chrome or Chromium installed'},async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ignis-webgl-')),file=path.join(folder,'page.html');
  fs.writeFileSync(file,page(pathToFileURL(path.join(__dirname,'..')).href));
  const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0',`--user-data-dir=${path.join(folder,'profile')}`,'--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist','--no-first-run','--no-default-browser-check','about:blank'],{stdio:['ignore','ignore','pipe']});
  try{
    const port=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(new Error('Chrome did not start')),20000);browser.stderr.on('data',chunk=>{text+=chunk;const match=/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(text);if(match){clearTimeout(timer);resolve(match[1]);}});browser.on('exit',()=>reject(new Error('Chrome exited: '+text.slice(-400))));});
    const result=await evaluate(port,pathToFileURL(file).href,'window.__result?JSON.stringify(window.__result):""');
    assert.ok(!result.error,result.error);
    for(const [key,value] of Object.entries(result).filter(([key])=>key!=='cleared')){
      // Same shape: the GPU smooths over 4 × 4 cells, so edges may move by about half a cell.
      assert.ok(value.covered>2000,`${key}: the picture is not empty (${value.covered} px)`);
      assert.ok(value.iou>.9,`${key}: drawn area overlaps by ${(value.iou*100).toFixed(1)} %`);
      assert.ok(value.colourDiff<40,`${key}: colours differ by ${value.colourDiff.toFixed(1)} on average`);
    }
    assert.ok(result.cleared,'drawing no run clears the picture');
  }finally{browser.kill();try{fs.rmSync(folder,{recursive:true,force:true});}catch{/* Chrome may still hold the profile on Windows */}}
});
