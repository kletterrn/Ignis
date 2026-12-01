/* Feed freshness: old data is shown as old with its age, never as current and never as missing. */
(function(root) {
  'use strict';
  const time=value=>{const ms=Date.parse(value||'');return Number.isFinite(ms)?ms:null;};
  // 'stale' means the last retrieval succeeded but is old. A failed last attempt is 'unavailable',
  // also when an older API still labels it 'stale': a failed attempt is checked later than its last success.
  function sourceState(source) {
    if(source.status!=='stale')return source.status;
    const checked=time(source.checked_at),success=time(source.last_success_at);
    return success===null||(checked!==null&&checked>success)?'unavailable':'stale';
  }
  function summarizeFeed(data,clientNow=Date.now()) {
    const sources=(data.sources||[]).map(source=>({...source,state:sourceState(source),lastSuccess:time(source.last_success_at)}));
    const count=state=>sources.filter(source=>source.state===state).length;
    const fresh=count('connected'),stale=count('stale');
    const status=!sources.length?data.status:fresh===sources.length?'connected':fresh?'partial':stale?'stale':count('configuration_missing')===sources.length?'configuration_missing':'unavailable';
    const successes=sources.map(source=>source.lastSuccess).filter(ms=>ms!==null);
    // The server's clock decides the age when it is supplied, so a wrong device clock cannot make old data look new.
    return {status,sources,fresh,stale,lastSuccess:successes.length?Math.max(...successes):null,clockOffset:(time(data.generated_at)??clientNow)-clientNow};
  }
  function ageText(ms) {
    const minutes=Math.max(0,Math.floor(ms/60000));
    if(minutes<1)return 'vor weniger als 1 Min.';
    if(minutes<120)return `vor ${minutes} Min.`;
    const hours=Math.round(minutes/60);
    return hours<48?`vor ${hours} Std.`:`vor ${Math.floor(hours/24)} Tagen`;
  }
  function feedAge(summary,clientNow=Date.now()) {
    return summary.lastSuccess===null?'':ageText(clientNow+summary.clockOffset-summary.lastSuccess);
  }
  // Counts are shown whenever the listed observations come from a real retrieval, however old.
  function showsData(status,observationCount) {
    return status==='connected'||status==='partial'||status==='stale'||(status==='unavailable'&&observationCount>0);
  }
  function connectionLabel(status) {
    return ({connected:'NASA FIRMS verbunden',partial:'Einige Satelliten nicht verfügbar',stale:'Satellitendaten veraltet',configuration_missing:'Satellitendaten noch nicht eingerichtet'})[status]||'Satellitendaten nicht verfügbar';
  }
  function statusMessage(status,age,fallback) {
    const last=age?` Zuletzt ${age} erfolgreich abgerufen.`:'';
    return ({connected:'Satellitendaten erfolgreich geladen.',partial:'Einige Satelliten sind nicht erreichbar.',configuration_missing:'Die Satellitendatenquelle ist noch nicht eingerichtet.',
      stale:`Die Satellitendaten wurden zuletzt ${age} abgerufen und sind nicht aktuell. Neuere Wärmehinweise können fehlen.`,
      unavailable:`NASA FIRMS ist momentan nicht erreichbar.${last} Vorhandene Beobachtungen können veraltet sein.`})[status]||fallback;
  }
  function sourceLabel(source,now) {
    if(source.state==='connected')return `${source.count??0} Hinweise`;
    if(source.state==='stale')return `Veraltet · Abruf ${ageText(now-source.lastSuccess)}`;
    return 'Nicht verfügbar';
  }
  const api={sourceState,summarizeFeed,ageText,feedAge,showsData,connectionLabel,statusMessage,sourceLabel};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.IgnisFeed=api;
})(typeof window!=='undefined'?window:globalThis);
