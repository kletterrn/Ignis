#!/usr/bin/env node
/* Runs the hindcast for the fires in fires.json and writes results.json and RESULTS.md.

     node validation/hindcast/run.cjs                 all fires, three generations of scenario definitions
     node validation/hindcast/run.cjs --fire <id>     one fire, printed only
     node validation/hindcast/run.cjs --sweep         candidate definitions on the tuning fires (writes SWEEP.txt)
     node validation/hindcast/run.cjs --sweep all     the same on all fires, printed only

   Downloads are cached under data/hindcast-cache (not in git); weather and perimeters of the fire
   set are kept in validation/hindcast/inputs so the comparison can be repeated. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const lib = require('./lib.cjs');
const before = require('./scenarios-before.cjs');
const {BASE, WORST} = lib.scenarios;

const args = process.argv.slice(2), option = name => { const at = args.indexOf(name); return at < 0 ? null : args[at + 1] ?? true; };
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, 'fires.json'), 'utf8'));
// before: first published (2de19a1); previous: shipped on 1 December 2026 (2ce9ce1); after: shipped now.
const SETS = {before: [before.BASE, before.WORST], previous: [before.PREVIOUS.BASE, before.PREVIOUS.WORST], after: [BASE, WORST]};
const SET_NAMES = {before: 'first', previous: '1 Dec', after: 'now'};
const evaluateHours = fireCase => [...new Set([1, 3, 6, 12, fireCase.spreadHours, ...(fireCase.observations || []).map(item => item.hours)].filter(Boolean))].sort((a, b) => a - b);
const horizonOf = fireCase => Math.ceil(Math.max(...evaluateHours(fireCase)));
const at = (scenario, hours) => scenario.at.find(item => Math.abs(item.minutes - hours * 60) < 1);

async function runFire(fireCase, list) {
  const {result} = await lib.hindcast(fireCase, list, {horizonHours: horizonOf(fireCase), evaluateHours: evaluateHours(fireCase)});
  return result;
}
const pad = (value, width) => String(value ?? '–').padStart(width);
function printFire(result) {
  const w = result.weather;
  console.log(`\n${result.name} [${result.role}] · scar ${result.scar.effisHa} ha (official ${result.scar.officialHa ?? '?'}) · wind ${w.windKmh} km/h, gusts ${w.gustKmh}, towards ${w.windToDeg}° · ${w.tempC} °C, ${w.humidity} % · fine fuel ${w.fineFuelMoistureStart} %`);
  console.log(`  start ${result.startUtc} at ${result.ignition.lon}, ${result.ignition.lat} (${result.ignition.basis})`);
  for (const [key, scenario] of Object.entries(result.scenarios)) {
    console.log(`  ${key.padEnd(14)} head ${pad(scenario.headRateStartMPerMin, 5)} m/min${scenario.crownFire ? ' crown' : '      '} · ` + scenario.at.map(item => `${Math.round(item.minutes / 6) / 10} h ${pad(item.modelHa, 7)} ha (covers ${pad(item.scarCovered, 4)}, inside ${pad(item.modelInsideScar, 4)}, dir ${pad(item.directionErrorDeg, 3)}°)`).join(' · ') + ` · scar area after ${scenario.minutesToScarArea ?? '>' + result.horizonHours * 60} min${scenario.reachedEdge ? ' · reached grid edge' : ''}`);
  }
}

// ---- summary and report ------------------------------------------------------------------------
// Error of the modelled area at the timed observations: every fire counts the same.
function observationError(fires, set, key, role) {
  const perFire = fires.filter(fire => fire.role === role && fire.observations.length).map(fire => fire.observations.map(item => Math.log(Math.max(item[set][key].ha, .01) / item.ha)));
  if (!perFire.length) return null;
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length, round = value => Math.round(value * 100) / 100;
  const absolute = mean(perFire.map(values => mean(values.map(Math.abs)))), bias = mean(perFire.map(mean));
  return {fires: perFire.length, observations: perFire.flat().length, meanAbsLog: round(absolute), typicalFactor: round(Math.exp(absolute)), meanLog: round(bias), biasFactor: round(Math.exp(bias)), withinFactor3: perFire.flat().filter(value => Math.abs(value) <= Math.log(3)).length, above: perFire.flat().filter(value => value > 0).length};
}
function report(output) {
  const lines = [], number = value => value === null || value === undefined ? '–' : new Intl.NumberFormat('en-US', {maximumFractionDigits: value < 10 ? 1 : 0}).format(value), percent = value => value === null || value === undefined ? '–' : Math.round(value * 100) + ' %';
  const ratio = value => value >= 10 ? '×' + Math.round(value) : '×' + (Math.round(value * 100) / 100);
  const sets = Object.keys(SET_NAMES), roles = [...new Set(output.fires.map(fire => fire.role))];
  lines.push('# Hindcast results', '', `Generated ${output.generatedAt.slice(0, 10)} by \`node validation/hindcast/run.cjs\`; do not edit by hand. Method, sources and limits are in [README.md](README.md), the discussion in [VALIDATION.md](../../VALIDATION.md).`, '',
    'Every figure compares the **unsuppressed** model with a fire that was fought, at least in part. Three generations of scenario definitions are shown: **first** as first published with the spread model (commit 2de19a1), **1 Dec** as shipped on 1 December 2026 after the first comparison (commit 2ce9ce1: conifer forest as fuel model 2), and **now** as shipped (roads, railways and watercourses as barriers by width; spotting across gaps in the unfavourable scenario). The *tuning* fires were used to choose the 1 December definitions; the *test* fires were looked at only afterwards and were not used to choose anything.', '');
  lines.push('## Fires', '', '| Fire | Set | Start (UTC) | Start location | EFFIS scar | Official area | Weather over the run (reanalysis) |', '| --- | --- | --- | --- | ---: | ---: | --- |');
  for (const fire of output.fires) lines.push(`| ${fire.name} | ${fire.role} | ${fire.startUtc.slice(0, 16).replace('T', ' ')} | ${fire.ignition.basis.startsWith('inferred') ? `inferred: upwind end of the scar (${fire.ignition.lat}, ${fire.ignition.lon})` : 'documented'} | ${number(fire.scar.effisHa)} ha | ${number(fire.scar.officialHa)} ha | wind ${fire.weather.windKmh} km/h, gusts ${fire.weather.gustKmh} km/h, ${fire.weather.tempC} °C, ${fire.weather.humidity} % |`);
  lines.push('', '## Modelled area at the times for which an area was reported', '', 'Model area in hectares, and in brackets the factor between model and report. A factor below 1 means the model burned less than was reported.', '',
    `| Fire | Set | Time after start | Reported | ${sets.map(set => 'Base ' + SET_NAMES[set]).join(' | ')} | ${sets.map(set => 'Unfavourable ' + SET_NAMES[set]).join(' | ')} |`, `| --- | --- | ---: | ---: | ${sets.map(() => '---:').join(' | ')} | ${sets.map(() => '---:').join(' | ')} |`);
  for (const fire of output.fires) for (const item of fire.observations) {
    const cell = (set, key) => `${number(item[set][key].ha)} (${ratio(item[set][key].ha / item.ha)})`;
    lines.push(`| ${fire.name} | ${fire.role} | ${item.hours} h | ${number(item.ha)} ha | ${sets.map(set => cell(set, 'base')).join(' | ')} | ${sets.map(set => cell(set, 'worst')).join(' | ')} |`);
  }
  lines.push('', 'What was reported, and by whom:', '');
  for (const fire of output.fires) for (const item of fire.observations) lines.push(`- ${fire.name}, ${item.hours} h: ${item.basis}.`);
  lines.push('', '## Error of the modelled area', '', 'Mean absolute logarithmic error over the timed reports, every fire weighted equally; the "typical factor" is its exponential (2 means: off by a factor of two, in either direction). The bias factor is above 1 when the model burns more than was reported.', '',
    `| Scenario | Fires | Reports | Typical factor ${sets.map(set => SET_NAMES[set]).join(' → ')} | Bias factor ${sets.map(set => SET_NAMES[set]).join(' → ')} | Reports within a factor of 3, ${sets.map(set => SET_NAMES[set]).join(' → ')} | Reports the model exceeds, now |`,'| --- | --- | ---: | --- | --- | --- | ---: |');
  for (const [key, name] of [['base', 'Base'], ['worst', 'Unfavourable']]) for (const role of roles) {
    const rows = sets.map(set => output.summary[set][key][role]);
    if (rows[0]) lines.push(`| ${name} | ${role} | ${rows[0].observations} | ${rows.map(row => row.typicalFactor).join(' → ')} | ${rows.map(row => row.biasFactor).join(' → ')} | ${rows.map(row => row.withinFactor3).join(' → ')} of ${rows[0].observations} | ${rows.at(-1).above} of ${rows[0].observations} |`);
  }
  lines.push('', '## Area by model hour', '', '| Fire | Scenario | 1 h | 3 h | 6 h | 12 h |', '| --- | --- | ---: | ---: | ---: | ---: |');
  for (const fire of output.fires) for (const key of ['base', 'worst']) for (const set of sets)
    lines.push(`| ${fire.name} | ${key === 'base' ? 'Base' : 'Unfavourable'} ${SET_NAMES[set]} | ${[1, 3, 6, 12].map(hours => number(at(fire[set][key], hours)?.modelHa) + ' ha').join(' | ')} |`);
  lines.push('', '## Shape and direction against the final scar', '', `At the reference time of each fire (the last timed report). "Scar covered" is the share of the EFFIS scar the model has reached; "inside scar" is the share of the modelled area that lies on the scar; the direction error is the angle between the bearings from the start to the centre of the scar and to the centre of the modelled area. Where the start is inferred from the scar, agreement in direction is partly built in.`, '',
    '| Fire | Reference time | Base 1 Dec: covered / inside / direction | Base now | Unfavourable 1 Dec | Unfavourable now | Base reaches the scar area, 1 Dec → now |', '| --- | ---: | --- | --- | --- | --- | --- |');
  for (const fire of output.fires) {
    const text = (set, key) => { const item = at(fire[set][key], fire.referenceHours); return `${percent(item.scarCovered)} / ${percent(item.modelInsideScar)} / ${item.directionErrorDeg === null ? '–' : item.directionErrorDeg + '°'}`; };
    const reach = set => fire[set].base.minutesToScarArea ? `after ${(fire[set].base.minutesToScarArea / 60).toFixed(1)} h` : `not within ${fire.horizonHours} h`;
    lines.push(`| ${fire.name} | ${fire.referenceHours} h | ${text('previous', 'base')} | ${text('after', 'base')} | ${text('previous', 'worst')} | ${text('after', 'worst')} | ${reach('previous')} → ${reach('after')} |`);
  }
  const timed = output.fires.filter(fire => fire.progression?.length);
  if (timed.length) {
    lines.push('', '## Timing against dated satellite detections', '', 'Each satellite overpass that detected the fire (NASA FIRMS yearly country files: MODIS about 1 km, VIIRS S-NPP 375 m) marks places the fire had reached by then. Only detections on or within 500 m of the EFFIS scar are used. "Reached" is the share of those detections the model has reached, within half a pixel, by the time of the overpass; the lag is the median time by which the model arrives after the overpass (negative: before; "never" when the model does not get there within the run). This tests timing and direction, not area. A detection marks heat somewhere within its pixel, possibly burning-out ground behind the front, and a fire that was fought can be detected where an unsuppressed model would long have passed.', '',
      '| Fire | Overpass (UTC) | Sensor | Hours after start | Detections | Reached by base, 1 Dec → now | Reached by unfavourable, 1 Dec → now | Median lag of base now (h) |', '| --- | --- | --- | ---: | ---: | --- | --- | ---: |');
    for (const fire of timed) for (const pass of fire.progression) lines.push(`| ${fire.name} | ${pass.time.slice(0, 16).replace('T', ' ')} | ${pass.product === 'modis' ? 'MODIS' : 'VIIRS'} | ${pass.hours} | ${pass.count} | ${percent(pass.base1dec.reachedShare)} → ${percent(pass.base.reachedShare)} | ${percent(pass.worst1dec.reachedShare)} → ${percent(pass.worst.reachedShare)} | ${pass.base.medianLagHours ?? 'never'} |`);
    const early = output.fires.filter(fire => fire.detections?.beforeStart.length);
    if (early.length) lines.push('', 'Detections on the scar before the stated outbreak time: ' + early.map(fire => `${fire.name} (${fire.detections.beforeStart.map(pass => `${pass.time.slice(0, 16).replace('T', ' ')} UTC ${pass.product === 'modis' ? 'MODIS' : 'VIIRS'}, ${pass.count}`).join('; ')})`).join(' · ') + '. They point to an earlier fire on the same ground or to a wrong start time.');
  }
  if (output.sensitivity?.length) {
    lines.push('', '## Sensitivity: station wind instead of reanalysis', '', 'Wind speed, direction and gusts from a nearby DWD station (hourly means of 10-minute values, the highest gust of the hour) replace the reanalysis; temperature and humidity stay. Definitions as shipped now. Not part of the error table above.', '',
      '| Fire | Station | Time after start | Reported | Base, reanalysis → station | Unfavourable, reanalysis → station |', '| --- | --- | ---: | ---: | --- | --- |');
    for (const item of output.sensitivity) for (const row of item.observations) {
      const fire = output.fires.find(entry => entry.id === item.id), reported = fire.observations.find(entry => entry.hours === row.hours);
      lines.push(`| ${item.name} | ${item.station} | ${row.hours} h | ${number(row.ha)} ha | ${number(reported.after.base.ha)} → ${number(row.base)} ha (${ratio(row.base / row.ha)}) | ${number(reported.after.worst.ha)} → ${number(row.worst)} ha (${ratio(row.worst / row.ha)}) |`);
    }
  }
  lines.push('', `Inputs: weather from the Open-Meteo historical archive (reanalysis, hourly); elevation from Terrain Tiles; land cover from the OpenFreeMap tile set \`${output.landCoverTiles}\`, which is the map of today and not of the fire year; scars from EFFIS. Runs that reach the edge of the 20 km model area are cut off there: ${output.fires.flatMap(fire => sets.flatMap(set => fire[set].worst.reachedEdge ? [`${fire.name} (unfavourable ${SET_NAMES[set]})`] : [])).join(', ') || 'none'}.`, '');
  return lines.join('\n');
}

(async () => {
  if (option('--fire')) {
    const fireCase = catalogue.fires.find(item => item.id === option('--fire'));
    if (!fireCase) throw new Error('Unknown fire id');
    printFire(await runFire(fireCase, [...SETS.previous.map(item => ({...item, key: item.key + '_1dec'})), ...SETS.after]));
    return;
  }
  if (option('--sweep')) {
    const sweep = require('./sweep.cjs'), everything = option('--sweep') === 'all';
    const text = await sweep.run(catalogue, runFire, everything ? null : 'tuning');
    if (!everything) fs.writeFileSync(path.join(__dirname, 'SWEEP.txt'), text);
    console.log(text);
    return;
  }
  const fires = [], only = option('--only');
  for (const fireCase of catalogue.fires.filter(item => !only || only.split(',').includes(item.id))) {
    const sets = {};
    for (const [name, list] of Object.entries(SETS)) sets[name] = await runFire(fireCase, list);
    const {scenarios: _, ...shared} = sets.after, observations = (fireCase.observations || []).map(item => ({...item, before: {}, previous: {}, after: {}}));
    for (const item of observations) for (const set of Object.keys(SETS)) for (const key of ['base', 'worst']) item[set][key] = {ha: at(sets[set].scenarios[key], item.hours).modelHa};
    fires.push({...shared, startBasis: fireCase.startBasis, suppression: fireCase.suppression ?? null, officialSource: fireCase.officialSource ?? null, referenceHours: fireCase.spreadHours, spreadBasis: fireCase.spreadBasis ?? null, observations, before: sets.before.scenarios, previous: sets.previous.scenarios, after: sets.after.scenarios,
      progression: sets.after.scenarios.base.progression.map((pass, k) => ({time: pass.time, product: pass.product, hours: pass.hours, count: pass.count, base: pass, worst: sets.after.scenarios.worst.progression[k], base1dec: sets.previous.scenarios.base.progression[k], worst1dec: sets.previous.scenarios.worst.progression[k]}))});
    printFire({...sets.after, scenarios: {base_1dec: sets.previous.scenarios.base, base_now: sets.after.scenarios.base, worst_1dec: sets.previous.scenarios.worst, worst_now: sets.after.scenarios.worst}});
  }
  // Sensitivity: the same fires with station wind instead of reanalysis wind, where a station is named.
  const sensitivity = [];
  for (const fireCase of catalogue.fires.filter(item => item.stationWind && (!only || only.split(',').includes(item.id)))) {
    const {result} = await lib.hindcast(fireCase, SETS.after, {horizonHours: horizonOf(fireCase), evaluateHours: evaluateHours(fireCase), stationWind: true});
    sensitivity.push({id: fireCase.id, name: fireCase.name, station: fireCase.stationWind.station, observations: (fireCase.observations || []).map(item => ({hours: item.hours, ha: item.ha, base: at(result.scenarios.base, item.hours).modelHa, worst: at(result.scenarios.worst, item.hours).modelHa}))});
  }
  if (only) { console.log(JSON.stringify(sensitivity, null, 1)); return; }
  const summary = {};
  for (const set of Object.keys(SETS)) { summary[set] = {}; for (const key of ['base', 'worst']) summary[set][key] = Object.fromEntries([...new Set(fires.map(fire => fire.role))].map(role => [role, observationError(fires, set, key, role)])); }
  const template = path.join(lib.CACHE, 'openfreemap', 'template.txt');
  const output = {generatedAt: new Date().toISOString(), landCoverTiles: fs.existsSync(template) ? fs.readFileSync(template, 'utf8').trim().replace('https://tiles.openfreemap.org/', '').replace('/{z}/{x}/{y}.pbf', '') : null,
    scenarios: Object.fromEntries(Object.entries(SETS)), summary, fires, sensitivity};
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(output, null, 1) + '\n');
  fs.writeFileSync(path.join(__dirname, 'RESULTS.md'), report(output));
  console.log('\nWrote validation/hindcast/results.json and RESULTS.md');
})().catch(error => { console.error(error); process.exit(1); });
