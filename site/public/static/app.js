'use strict';
const config = JSON.parse(document.getElementById('app-config').textContent);
const $ = (id) => document.getElementById(id);
const apiUrl = path => (config.apiBase||'')+path;
let observations = [], visible = [], hours = 24, feedStatus = 'loading', feedMessage = '', feedSummary = {lastSuccess:null,clockOffset:0}, map, popup, requestId = 0;
const number = new Intl.NumberFormat('de-DE', {maximumFractionDigits: 1});
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const {confidence, industrial, buildHotZones} = window.IgnisZones;
const {composeStyle, germanStyle, imageryStyle, createStyleSwitcher} = window.IgnisMaps;
const {assessObservations} = window.IgnisVerification;
const {summarizeFeed, feedAge, showsData, connectionLabel, statusMessage, sourceLabel} = window.IgnisFeed;
const basemapCache = new Map();
let activeBasemap = 'streets';
let terrainEnabled = false;
let hotZones = buildHotZones([]);
const selectedSources = new Set([config.source in config.sources ? config.source : Object.keys(config.sources)[0]]);
function collection() {
  return {type:'FeatureCollection',features:visible.map(o => ({type:'Feature',geometry:{type:'Point',coordinates:[o.longitude,o.latitude]},properties:{...o,level:confidence(o.confidence),industrial:industrial(o)}}))};
}
function resetView() {
  if (!map) return;
  if (config.view.bounds) map.fitBounds(config.view.bounds, {padding:45,duration:reducedMotion?0:700});
  else map.flyTo({...config.view,duration:reducedMotion?0:700});
}
function mapNotice(message) { $('map-error').textContent = message; $('map-error').hidden = false; }
function cartoStyle(name) {
  return `https://basemaps.cartocdn.com/gl/${name === 'dark' ? 'dark-matter' : 'voyager'}-gl-style/style.json`;
}
// Authenticate CARTO resources only; never forward this key to other providers.
function cartoRequest(url) {
  const resource = new URL(url, window.location.href);
  if (resource.protocol === 'https:' && (resource.hostname === 'basemaps.cartocdn.com' || resource.hostname.endsWith('.basemaps.cartocdn.com'))) {
    resource.searchParams.set('key', config.cartoKey);
    return {url:resource.href};
  }
  return {url};
}
async function loadBasemap(name) {
  if(name==='imagery') return imageryStyle();
  if(!config.cartoKey || config.cartoKey==='PASTE_YOUR_CARTO_BASEMAP_KEY_HERE') return {version:8,glyphs:'https://tiles.basemaps.cartocdn.com/fonts/{fontstack}/{range}.pbf',sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,attribution:'© OpenStreetMap contributors'}},layers:[{id:'osm',type:'raster',source:'osm'}]};
  if(basemapCache.has(name))return basemapCache.get(name);
  const response=await fetch(cartoRequest(cartoStyle(name)).url,{signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Die Karte konnte nicht geladen werden. Prüfe den CARTO-Schlüssel oder wähle Satellitenbild.');
  const style=germanStyle(await response.json());
  basemapCache.set(name,style);return style;
}
const switchBasemap=createStyleSwitcher(loadBasemap,(base,name)=>{
  // Data is read at apply time, so source/filter changes during loading are preserved.
  // Rebuild terrain sources together with their style to avoid stale DEM caches.
  map.setStyle(composeStyle(base,collection(),hotZones,$('show-hotspots').checked,$('show-zones').checked,terrainEnabled),{diff:false});
  activeBasemap=name;
  $('map-error').hidden=true;
  $('basemap-note').textContent=name==='imagery'?'Esri-Satellitenbild · Aufnahmedatum unterschiedlich · kein Livebild':'Kartendaten © OpenStreetMap';
});
async function changeBasemap(name) {
  if(!map)return;
  $('basemap-note').textContent='Karte wird geladen …';
  try {await switchBasemap(name);}
  catch(error){
    if(name!=='imagery' && activeBasemap==='streets' && !basemapCache.has('streets')) {
      try { await switchBasemap('imagery'); $('basemap').value='imagery'; mapNotice('Die Standardkarte ist nicht verfügbar. Stattdessen wird das Satellitenbild angezeigt.'); return; } catch {}
    }
    $('basemap').value=activeBasemap;mapNotice(error.message);$('basemap-note').textContent='Kartenwechsel fehlgeschlagen. Die bisherigen Daten bleiben erhalten.';
  }
}
async function changeDimension() {
  if(!map) return;
  terrainEnabled=$('map-dimension').value==='3d';
  $('terrain-note').textContent=terrainEnabled?'Geländehöhen werden geladen … Zum Erkennen von Relief näher heranzoomen.':'2D-Ansicht · Flächenangaben werden unabhängig von der Ansicht berechnet.';
  await changeBasemap($('basemap').value);
  map.easeTo({pitch:terrainEnabled?60:0,bearing:terrainEnabled?map.getBearing():0,duration:reducedMotion?0:700});
}
function initMap() {
  if (!window.maplibregl) { mapNotice('Die Karte konnte nicht geladen werden. Prüfe deine Internetverbindung. Die Wärmehinweise bleiben in der Liste sichtbar.'); return; }
  try {
    const empty={version:8,glyphs:'https://tiles.basemaps.cartocdn.com/fonts/{fontstack}/{range}.pbf',sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#14241f'}}]};
    map = new maplibregl.Map({container:'map',style:composeStyle(empty,collection(),hotZones,true,true),transformRequest:cartoRequest,center:config.view.center||[10.45,51.15],zoom:config.view.zoom||5,attributionControl:true});
    map.addControl(new maplibregl.NavigationControl({showCompass:true,visualizePitch:true}), 'top-right');
    map.addControl(new maplibregl.FullscreenControl(), 'top-right');
    map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-right');
    resetView();
    map.on('sourcedata',event=>{
      if(terrainEnabled&&event.sourceId==='terrain-dem'&&event.isSourceLoaded) $('terrain-note').textContent='3D-Gelände · Höhenmaßstab 1:1 · Höhenmodell, keine Liveaufnahme. Drehen/neigen: rechte Maustaste, Umschalt + Pfeiltasten oder zwei Finger.';
    });
    map.on('error', event => {
      if(event.sourceId==='terrain-dem'||event.error?.message?.includes('elevation-tiles-prod')) {
        if(!terrainEnabled)return;
        terrainEnabled=false;$('map-dimension').value='2d';
        $('terrain-note').textContent='Geländedaten nicht verfügbar. Rückkehr zur 2D-Ansicht; 3D kann erneut gewählt werden.';
        changeBasemap($('basemap').value);map.easeTo({pitch:0,duration:0});return;
      }
      mapNotice('Karteninhalte konnten nicht geladen werden. Prüfe deine Verbindung oder wähle eine andere Kartenansicht.');
    });
    // No style.load dependency: style diffing can remove overlays without firing it.
    map.once('load',()=>changeBasemap($('basemap').value));
    // Overpass panel for the map centre, recalculated when the map comes to rest.
    let coverageTimer=null;const coverageUpdate=()=>{clearTimeout(coverageTimer);coverageTimer=setTimeout(()=>{const c=map.getCenter();window.IgnisCoverage?.renderPanel(c.lat,c.lng);},1200);};
    map.on('moveend',coverageUpdate);map.once('load',coverageUpdate);
      map.on('click','zone-fill',event=>{
        const pointLayers=['hotspots','high-fire','clusters'].filter(id=>map.getLayer(id));
        if(pointLayers.length && map.queryRenderedFeatures(event.point,{layers:pointLayers}).length) return;
        const zone=event.features[0].properties, content=element('div','popup-content');
        content.append(element('div','popup-title','Ungefähres Sensorumfeld'));
        content.append(element('div','',`Radius ca. ${zone.radius_m} m · ${zone.method}`));
        content.append(element('div','',`Satelliten: ${zone.satellites}`));
        content.append(element('div','',`Neuester Hinweis: ${zone.latest}`));
        content.append(element('div','', 'Aus Satellitenpixeln abgeleiteter Kontext. Keine Brandgrenze, keine Hektarangabe; Scan-Ausrichtung unbekannt.'));
        popup?.remove();popup=new maplibregl.Popup({maxWidth:'320px'}).setLngLat(event.lngLat).setDOMContent(content).addTo(map);
      });
      for(const layer of ['hotspots','high-fire']) map.on('click',layer,event => selectObservation(event.features[0].properties));
      map.on('click','clusters',async event => {
        try { const f=event.features[0]; const zoom=await map.getSource('detections').getClusterExpansionZoom(f.properties.cluster_id); map.easeTo({center:f.geometry.coordinates,zoom,duration:reducedMotion?0:500}); } catch { mapNotice('Die Gruppe konnte nicht geöffnet werden. Bitte näher heranzoomen.'); }
      });
      for (const layer of ['clusters','hotspots','high-fire','zone-fill']) {
        map.on('mouseenter',layer,()=>map.getCanvas().style.cursor='pointer');
        map.on('mouseleave',layer,()=>map.getCanvas().style.cursor='');
      }
  } catch { mapNotice('Dein Browser unterstützt die Karte möglicherweise nicht. Die Wärmehinweise können weiterhin angesehen und exportiert werden.'); }
}
function setZones() {
  for(const layer of ['zone-fill','zone-outline']) if(map?.getLayer(layer)) map.setLayoutProperty(layer,'visibility',$('show-zones').checked?'visible':'none');
  popup?.remove();
}
function setHotspots() {
  for (const layer of ['clusters','cluster-count','hotspot-glow','hotspots','high-fire']) if (map?.getLayer(layer)) map.setLayoutProperty(layer,'visibility',$('show-hotspots').checked?'visible':'none');
  if (!$('show-hotspots').checked) popup?.remove();
}
function confidenceLabel(level) { return level==='high'?'Hoch':level==='nominal'?'Mittel':'Niedrig / unbekannt'; }
function verificationLabel(value) { return value==='Cross-satellite support'?'Mehrere Satelliten':'Nicht bestätigt'; }
function element(tag, className, text) { const node=document.createElement(tag); node.className=className; if (text !== undefined) node.textContent=text; return node; }
function selectObservation(o) {
  if (!map) return;
  const coordinates=[Number(o.longitude),Number(o.latitude)];
  map.flyTo({center:coordinates,offset:[0,90],zoom:Math.max(map.getZoom(),10),duration:reducedMotion?0:900});
  popup?.remove();
  const content=element('div','popup-content');
  content.append(element('div','popup-title',industrial(o)?'Wärmehinweis im Industrie-/statischen Kontext':'Wärmehinweis · ungeprüft'));
  content.append(element('p','',o.context_kind==='unknown'?'Industriekontext unbekannt; fehlende Registereinträge schließen Industrie nicht aus.':industrial(o)?`${o.context_name||'Statische Quelle'} · ${o.context_source||''} · Abstand ${o.context_distance_m??'?'} m. Standortkontext, keine Entwarnung: Auch Industrieanlagen können brennen.`:'Industriekontext noch nicht abgefragt.'));
  for (const [label,value] of [['Ort',`${coordinates[1].toFixed(3)}, ${coordinates[0].toFixed(3)}`],['Datenquelle',o.dataset||o.source],['Satellit',o.satellite],['Sensor',o.sensor],['Erkannt',o.detected_at],['Einstufung',confidenceLabel(confidence(o.confidence))],['Wärmeleistung',`${o.frp} MW`],['Tag / Nacht',o.daynight==='D'?'Tag':o.daynight==='N'?'Nacht':o.daynight]]) {
    const row=element('div','popup-row');row.append(element('span','',label),element('b','',String(value)));content.append(row);
  }
  const evidence=element('div','verification-evidence');
  evidence.append(element('strong','',industrial(o)?'Industriekontext · keine Brandbestätigung':verificationLabel(o.verification)),element('p','',o.verification_detail||'Kein zusätzlicher Abgleich verfügbar.'),element('p','','Kein bestätigter Waldbrand. Prüfe offizielle Meldungen. Das Satellitenbild ist kein Livebild.'));
  content.append(evidence);
  // How far the satellite picture supports the hint: repeated detections, later scans without a hint, clouds.
  const trustBox=element('div','trust-box');trustBox.append(element('strong','','Wie belastbar ist der Hinweis?'),element('p','','Überflüge und Bewölkung werden geprüft …'));content.append(trustBox);
  window.IgnisCoverage?.trust(o,observations,selectedSources).then(info=>{
    const lines=[element('strong','',info.label),element('p','',info.detail)];
    if(info.cloudAtDetection!=null)lines.push(element('p','',`Bewölkung zur Erkennungszeit laut Modell: ${Math.round(info.cloudAtDetection)} %.`));
    if(info.next)lines.push(element('p','',`Nächster Überflug der angezeigten Quellen: ${window.IgnisCoverage.describe(info.next)}.`));
    if(info.note)lines.push(element('p','',info.note));
    trustBox.replaceChildren(...lines);
  }).catch(()=>{trustBox.replaceChildren(element('strong','','Wie belastbar ist der Hinweis?'),element('p','','Überflugdaten derzeit nicht verfügbar.'));});
  window.IgnisForecast?.offerObservation(content,o);window.IgnisForecast?.observationSelected(o);
  popup=new maplibregl.Popup({offset:12,maxWidth:'320px'}).setLngLat(coordinates).setDOMContent(content).addTo(map);
}
function render() {
  popup?.remove();
  const query=$('search').value.trim().toLowerCase(), level=$('confidence').value;
  visible=observations.filter(o=>($('show-industry').checked||!industrial(o))&&(level==='all'||confidence(o.confidence)===level)&&`${o.satellite} ${o.sensor} ${o.latitude} ${o.longitude} ${o.context_name||''}`.toLowerCase().includes(query));
  const connected=feedStatus==='connected'||feedStatus==='partial';
  // Stale data stays visible with its age; only a feed without usable data shows dashes.
  const showData=showsData(feedStatus,observations.length), age=feedAge(feedSummary);
  const caveat=feedStatus==='partial'?' · einige Quellen nicht verfügbar':feedStatus==='stale'?` · Datenstand veraltet (letzter Abruf ${age})`:feedStatus==='unavailable'?' · Quelle derzeit nicht erreichbar, Datenstand kann veraltet sein':'';
  hotZones=buildHotZones(visible);
  const supported=visible.filter(o=>o.verification==='Cross-satellite support').length;
  $('verification-summary').textContent=showData?`${supported} Hinweise mit Übereinstimmung mehrerer Satelliten · ${visible.length-supported} ohne solchen Abgleich. ${observations.filter(industrial).length} Hinweise im Industrie-/statischen Kontext (grau). Keine unabhängige Brandbestätigung · ${hours} Std.${caveat}.`:'Abgleich verfügbar, sobald Satellitendaten geladen sind.';
  $('zone-count').textContent=showData?`${hotZones.features.length} Sensorumfelder`:'Keine Bereichsdaten verfügbar';
  map?.getSource('hot-zones')?.setData(hotZones);
  $('total').textContent=showData?number.format(visible.length):'—';
  $('high').textContent=showData?number.format(visible.filter(o=>confidence(o.confidence)==='high').length):'—';
  $('power').textContent=showData?number.format(visible.reduce((sum,o)=>sum+o.frp,0)):'—';
  $('window-caption').textContent=`Letzte ${hours} ${hours===1?'Stunde':'Stunden'} · ${feedStatus==='stale'?`Datenstand ${age}`:'gefiltert'}`;
  $('list-count').textContent=visible.length;
  $('mapped-count').textContent=`${number.format(visible.length)} Hinweise · ${hours} Std.`;
  $('export').disabled=!visible.length;
  $('list-summary').textContent=visible.length>200?`200 von ${visible.length} Hinweisen`:`${visible.length} Hinweise`;
  const list=$('detection-list');list.replaceChildren();
  if (!visible.length) {
    const empty=element('div','empty-state');
    const title=feedStatus==='loading'?'Verbindung wird hergestellt':feedStatus==='configuration_missing'?'Satellitendaten einrichten':feedStatus==='unavailable'?'Satellitendaten nicht verfügbar':observations.length?'Keine passenden Wärmehinweise':feedStatus==='stale'?'Keine Hinweise im letzten Datenstand':'Keine Hinweise in diesem Zeitraum';
    const message=connected||feedStatus==='stale'?(observations.length?'Versuche einen anderen Suchbegriff oder Filter.':feedStatus==='stale'?`Der letzte Abruf war ${age}; neuere Wärmehinweise können fehlen. Keine Hinweise bedeuten nicht, dass es keine Brände gibt.`:'Versuche einen längeren Zeitraum. Keine Hinweise bedeuten nicht, dass es keine Brände gibt.'):feedMessage||'Satellitendaten werden abgerufen.';
    empty.append(element('h3','',title),element('p','',message));list.append(empty);
  }
  for (const o of visible.slice(0,200)) {
    const button=element('button','detection');
    const top=element('div','detection-top'),bottom=element('div','detection-bottom');
    top.append(element('span','',`${o.latitude.toFixed(3)}°, ${o.longitude.toFixed(3)}°`),element('span','confidence-pill',confidenceLabel(confidence(o.confidence))));
    bottom.append(element('span','',`${o.satellite} · ${number.format(o.frp)} MW`),element('span','',o.detected_at.slice(5)));
    button.append(top,bottom,element('div','verification-badge',industrial(o)?'Industriekontext · keine Brandbestätigung':verificationLabel(o.verification)));button.addEventListener('click',()=>{selectObservation(o);document.querySelectorAll('.detection.selected').forEach(node=>node.classList.remove('selected'));button.classList.add('selected');});list.append(button);
  }
  map?.getSource('detections')?.setData(collection());
}
async function refresh() {
  const id=++requestId;
  for(const id of Object.keys(config.sources)) $('status-'+id).textContent=selectedSources.has(id)?'Wird aktualisiert …':'Nicht ausgewählt';
  if(!selectedSources.size){observations=[];feedStatus='configuration_missing';feedMessage='Wähle mindestens einen Satelliten aus.';$('source-message').textContent=feedMessage;$('connection-label').textContent='Kein Satellit ausgewählt';$('network-summary').textContent='0 ausgewählt';$('source-caption').textContent='Keine Datenquelle ausgewählt';$('connection-dot').className='';$('refresh').disabled=false;render();return;}
  $('refresh').disabled=true;$('connection-label').textContent='Satellitendaten werden aktualisiert …';
  try {
    const response=await fetch(apiUrl(`/api/observations?hours=${hours}&sources=${encodeURIComponent([...selectedSources].join(','))}`),{signal:AbortSignal.timeout(55000)});
    const data=await response.json();
    if (id!==requestId) return;
    if (!Array.isArray(data.observations)) throw new Error('Ungültige Antwort');
    // The status is derived from the per-source records, so an older API that reports stale data as unavailable is still read correctly.
    feedSummary=summarizeFeed(data);observations=assessObservations(data.observations);feedStatus=feedSummary.status;
    const age=feedAge(feedSummary), stamp=value=>new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'});
    for(const source of feedSummary.sources) $('status-'+source.id).textContent=sourceLabel(source,Date.now()+feedSummary.clockOffset);
    if(feedStatus==='configuration_missing') for(const source of selectedSources) $('status-'+source).textContent='API-Schlüssel fehlt';
    $('network-summary').textContent=feedStatus==='stale'?'Daten veraltet':`${feedSummary.fresh} / ${selectedSources.size} verbunden`;
    $('source-caption').textContent=`${selectedSources.size} ausgewählte Satelliten`;
    $('source-message').textContent=feedMessage=statusMessage(feedStatus,age,data.message);
    $('checked-at').textContent=feedStatus==='stale'?`Letzter Abruf ${age} (${stamp(feedSummary.lastSuccess)} Uhr) · Daten können veraltet sein`:data.checked_at?`${feedStatus==='unavailable'?'Letzter Abrufversuch':'Letzter Abruf'}: ${stamp(data.checked_at)} Uhr`:'Noch keine erfolgreiche Datenerfassung';
  } catch {
    if(id!==requestId)return;
    observations=[];feedSummary={lastSuccess:null,clockOffset:0};feedStatus='unavailable';feedMessage='Daten konnten nicht abgerufen werden. Prüfe die Verbindung und versuche es erneut.';
    $('checked-at').textContent='Aktualisierung fehlgeschlagen';
    $('source-message').textContent=feedMessage;
    for(const source of selectedSources) $('status-'+source).textContent='Nicht verfügbar';
    $('network-summary').textContent=`0 / ${selectedSources.size} verbunden`;
  } finally {
    if(id===requestId){$('refresh').disabled=false;$('connection-label').textContent=connectionLabel(feedStatus);$('connection-dot').className=feedStatus==='connected'?'connected':'';render();window.IgnisForecast?.observationsUpdated(observations);}
  }
}
$('refresh').addEventListener('click',refresh);
for(const button of document.querySelectorAll('[data-hours]')) button.addEventListener('click',()=>{
  hours=Number(button.dataset.hours);observations=[];feedStatus='loading';feedMessage='Hinweise für den gewählten Zeitraum werden geladen.';render();
  for(const item of document.querySelectorAll('[data-hours]')){item.classList.toggle('selected',item===button);item.setAttribute('aria-pressed',String(item===button));}
  refresh();
});
$('confidence').addEventListener('change',render);$('search').addEventListener('input',render);
$('show-industry').addEventListener('change',render);
$('show-zones').addEventListener('change',setZones);
$('show-hotspots').addEventListener('change',setHotspots);$('fit-map').addEventListener('click',resetView);
$('basemap').addEventListener('change',()=>changeBasemap($('basemap').value));
$('map-dimension').addEventListener('change',changeDimension);
$('export').addEventListener('click',()=>{
  const columns=['latitude','longitude','detected_at','satellite','sensor','confidence','frp','daynight','source','dataset','verification','verification_detail','scan_km','track_km','context_kind','context_name','context_source','context_checked_at','context_distance_m'];
  const cell=value=>'"'+String(value??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const csv=[columns.join(','),...visible.map(o=>columns.map(key=>cell(o[key])).join(','))].join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download=`ignis-observations-${hours}h.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('region-caption').textContent=config.area==='5.8,47.2,15.1,55.1'?'Deutschland und Umgebung':config.area.toLowerCase()==='world'?'Weltweit':`Beobachtete Region · ${config.area}`;
for(const [id,label] of Object.entries(config.sources)) {
  const card=element('label','satellite-source');
  const input=document.createElement('input');input.type='checkbox';input.checked=selectedSources.has(id);input.value=id;input.setAttribute('aria-label',label);
  const details=element('span','satellite-details');details.append(element('strong','',label));
  const status=element('small','', 'Wartet');status.id='status-'+id;details.append(status);card.append(input,details);$('satellite-sources').append(card);
  input.addEventListener('change',()=>{if(input.checked)selectedSources.add(id);else selectedSources.delete(id);observations=[];feedStatus='loading';render();refresh();});
}
$('source-caption').textContent=`${selectedSources.size} ausgewählte ${selectedSources.size===1?'Datenquelle':'Datenquellen'}`;
function clock(){ $('clock').textContent=new Date().toLocaleDateString('de-DE',{day:'2-digit',month:'short',year:'numeric',timeZone:'Europe/Berlin'}); }
clock();initMap();refresh();setInterval(()=>{if(!document.hidden)refresh();},600000);
