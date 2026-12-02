/* Evidence screening only: nearby thermal observations do not establish wildfire. */
(function(root){
  'use strict';
  const {confidence,industrial}=typeof module!=='undefined'&&module.exports?require('./hotzones.js'):root.IgnisZones;
  function time(o){return Date.parse(String(o.detected_at).replace(' UTC','Z').replace(' ','T'));}
  function distance(a,b){
    const rad=Math.PI/180, lat=(b.latitude-a.latitude)*rad, lon=(b.longitude-a.longitude)*rad;
    const h=Math.sin(lat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(lon/2)**2;
    return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  function assessObservations(observations){
    return observations.map(o=>{
      const supports=observations.filter(other=>other!==o && o.satellite && other.satellite && other.satellite!==o.satellite && confidence(o.confidence)!=='low' && confidence(other.confidence)!=='low' && Math.abs(time(other)-time(o))<=3*3600000 && distance(o,other)<=1);
      const satellites=[...new Set(supports.map(other=>other.satellite))];
      return {...o,verification:supports.length?'Cross-satellite support':'Unverified',verification_detail:supports.length?`${supports.length} nahe Wärmehinweise von ${satellites.join(', ')} im Umkreis von 1 km und ±3 Stunden. Nächster Hinweis: ${Math.min(...supports.map(other=>distance(o,other))).toFixed(2)} km entfernt. Zeiten: ${[...new Set(supports.map(other=>other.detected_at))].join('; ')}. Das unterstützt den Hinweis auf eine Wärmequelle, nicht zwingend auf einen Waldbrand.`:'Kein passender Hinweis eines anderen Satelliten innerhalb von 1 km und ±3 Stunden. Das bedeutet nicht, dass der Hinweis falsch ist.'};
    });
  }
  // Screening order for automatic model runs: outside industrial context, then cross-satellite
  // support, source confidence, radiative power and recency. A ranking of hints, not a fire confirmation.
  function mostSignificant(observations){
    const level={high:2,nominal:1,low:0};
    const ranked=observations.filter(o=>!industrial(o)&&Number.isFinite(Number(o.latitude))&&Number.isFinite(Number(o.longitude))).map(o=>({o,score:[o.verification==='Cross-satellite support'?1:0,level[confidence(o.confidence)],Number(o.frp)||0,time(o)||0]}));
    ranked.sort((a,b)=>{for(let k=0;k<4;k++)if(a.score[k]!==b.score[k])return b.score[k]-a.score[k];return 0;});
    return ranked[0]?.o||null;
  }
  // Overpasses with a hint within 1 km of `o` (one per satellite and 15-minute slot), including o's own.
  function persistence(o,observations){
    const slots=new Map();
    for(const other of observations){
      if(distance(o,other)>1||!Number.isFinite(time(other)))continue;
      const key=(other.dataset||other.satellite||'')+'|'+(other.satellite||'')+'|'+Math.round(time(other)/900000);
      if(!slots.has(key))slots.set(key,{time:time(other),satellite:other.satellite,dataset:other.dataset});
    }
    const list=[...slots.values()].sort((a,b)=>a.time-b.time);
    return {passes:list.length,satellites:[...new Set(list.map(item=>item.satellite).filter(Boolean))],first:list[0]?.time??null,last:list.at(-1)?.time??null};
  }
  /* How far the picture supports a hint, never a confirmation. `later` = overpasses of the shown feeds over
     the place after the hint ({time, satellite, feed, edge, cloud: model cloud cover in % or null}); each is
     checked for a hint within 1 km and 15 minutes. Returns {code, label, detail, persistence, later}. */
  function trustState(o,observations,later=[]){
    const seen=persistence(o,observations),cross=o.verification==='Cross-satellite support';
    const checked=later.filter(pass=>pass.time>time(o)+15*60000).map(pass=>({...pass,redetected:observations.some(other=>other.dataset===pass.feed&&Math.abs(time(other)-pass.time)<=15*60000&&distance(o,other)<=1)}));
    const missed=checked.filter(pass=>!pass.redetected),clearMiss=missed.filter(pass=>pass.cloud!=null&&pass.cloud<50&&!pass.edge);
    const passText=`${seen.passes} ${seen.passes===1?'Überflug':'Überflüge'} mit Hinweis innerhalb 1 km`;
    const missText=missed.length?` · ${missed.length} ${missed.length===1?'späterer Überflug':'spätere Überflüge'} ohne Hinweis${clearMiss.length?`, davon ${clearMiss.length} bei laut Modell geringer Bewölkung`:', Bewölkung dabei laut Modell hoch oder unbekannt'}`:'';
    const base={persistence:seen,later:checked};
    if(industrial(o))return {...base,code:'industrial',label:'Industrie-/statischer Kontext · nicht bestätigt',detail:`Registrierter Betrieb in der Nähe. ${passText}${missText}. Auch Industrieanlagen können brennen.`};
    if(seen.passes>=2&&cross)return {...base,code:'repeated-cross',label:'Wiederholt und von mehreren Satelliten erkannt · nicht bestätigt',detail:`${passText} (${seen.satellites.join(', ')})${missText}. Spricht für eine anhaltende Wärmequelle, nicht zwingend für einen Waldbrand.`};
    if(seen.passes>=2)return {...base,code:'repeated',label:'Wiederholt erkannt · nicht bestätigt',detail:`${passText}${missText}. Spricht für eine anhaltende Wärmequelle, nicht zwingend für einen Waldbrand.`};
    if(clearMiss.length)return {...base,code:'single-not-seen-again',label:'Einzelhinweis, später nicht wieder erkannt · nicht bestätigt',detail:`${passText}${missText}. Das Feuer kann erloschen sein, die Quelle kurzlebig oder klein; ein Fehlalarm ist möglich. Keine Entwarnung.`};
    if(cross)return {...base,code:'cross',label:'Mehrere Satelliten · nicht bestätigt',detail:`${passText}${missText}.`};
    return {...base,code:'single',label:'Einzelhinweis · nicht bestätigt',detail:`${passText}${missText}. Bestätigung nur durch Erkundung vor Ort oder Meldung der Leitstelle.`};
  }
  const api={assessObservations,mostSignificant,persistence,trustState};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.IgnisVerification=api;
})(typeof window!=='undefined'?window:globalThis);
