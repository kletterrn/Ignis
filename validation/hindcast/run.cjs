#!/usr/bin/env node
/* Runs the hindcast for the fires in fires.json and writes results.json and RESULTS.md.

     node validation/hindcast/run.cjs                 all fires, scenarios before and after calibration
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
const SETS = {before: [before.BASE, before.WORST], after: [BASE, WORST]};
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
  return {fires: perFire.length, observations: perFire.flat().length, meanAbsLog: round(absolute), typicalFactor: round(Math.exp(absolute)), meanLog: round(bias), biasFactor: round(Math.exp(bias)), withinFactor3: perFire.flat().filter(value => Math.abs(value) <= Math.log(3)).length};
}
function report(output) {
  const lines = [], number = value => value === null || value === undefined ? '–' : new Intl.NumberFormat('en-US', {maximumFractionDigits: value < 10 ? 1 : 0}).format(value), percent = value => value === null || value === undefined ? '–' : Math.round(value * 100) + ' %';
  const ratio = value => value >= 10 ? '×' + Math.round(value) : '×' + (Math.round(value * 100) / 100);
  lines.push('# Hindcast results', '', `Generated ${output.generatedAt.slice(0, 10)} by \`node validation/hindcast/run.cjs\`; do not edit by hand. Method, sources and limits are in [README.md](README.md), the discussion in [VALIDATION.md](../../VALIDATION.md).`, '',
    'Every figure compares the **unsuppressed** model with a fire that was fought, at least in part. "Before" is the scenario definition first published with the spread model (commit 2de19a1); "after" is the definition now shipped. The three *tuning* fires were used to choose the new definition, the two *test* fires were run only afterwards.', '');
  lines.push('## Fires', '', '| Fire | Set | Start (UTC) | Start location | EFFIS scar | Official area | Weather over the run (reanalysis) |', '| --- | --- | --- | --- | ---: | ---: | --- |');
  for (const fire of output.fires) lines.push(`| ${fire.name} | ${fire.role} | ${fire.startUtc.slice(0, 16).replace('T', ' ')} | ${fire.ignition.basis.startsWith('inferred') ? `inferred: upwind end of the scar (${fire.ignition.lat}, ${fire.ignition.lon})` : 'documented'} | ${number(fire.scar.effisHa)} ha | ${number(fire.scar.officialHa)} ha | wind ${fire.weather.windKmh} km/h, gusts ${fire.weather.gustKmh} km/h, ${fire.weather.tempC} °C, ${fire.weather.humidity} % |`);
  lines.push('', '## Modelled area at the times for which an area was reported', '', 'Model area in hectares, and in brackets the factor between model and report. A factor below 1 means the model burned less than was reported.', '',
    '| Fire | Set | Time after start | Reported | Base before | Base after | Unfavourable before | Unfavourable after |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const fire of output.fires) for (const item of fire.observations) {
    const cell = (set, key) => `${number(item[set][key].ha)} (${ratio(item[set][key].ha / item.ha)})`;
    lines.push(`| ${fire.name} | ${fire.role} | ${item.hours} h | ${number(item.ha)} ha | ${cell('before', 'base')} | ${cell('after', 'base')} | ${cell('before', 'worst')} | ${cell('after', 'worst')} |`);
  }
  lines.push('', 'What was reported, and by whom:', '');
  for (const fire of output.fires) for (const item of fire.observations) lines.push(`- ${fire.name}, ${item.hours} h: ${item.basis}.`);
  lines.push('', '## Error of the modelled area', '', 'Mean absolute logarithmic error over the timed reports, every fire weighted equally; the "typical factor" is its exponential (2 means: off by a factor of two, in either direction). The bias factor is above 1 when the model burns more than was reported.', '',
    '| Scenario | Fires | Reports | Typical factor before | Typical factor after | Bias factor before | Bias factor after | Reports within a factor of 3, before → after |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const [key, name] of [['base', 'Base'], ['worst', 'Unfavourable']]) for (const role of ['tuning', 'test']) {
    const a = output.summary.before[key][role], b = output.summary.after[key][role];
    if (a) lines.push(`| ${name} | ${role} | ${a.observations} | ${a.typicalFactor} | ${b.typicalFactor} | ${a.biasFactor} | ${b.biasFactor} | ${a.withinFactor3} → ${b.withinFactor3} of ${a.observations} |`);
  }
  lines.push('', '## Area by model hour', '', '| Fire | Scenario | 1 h | 3 h | 6 h | 12 h |', '| --- | --- | ---: | ---: | ---: | ---: |');
  for (const fire of output.fires) for (const [set, key, name] of [['before', 'base', 'Base before'], ['after', 'base', 'Base after'], ['before', 'worst', 'Unfavourable before'], ['after', 'worst', 'Unfavourable after']])
    lines.push(`| ${fire.name} | ${name} | ${[1, 3, 6, 12].map(hours => number(at(fire[set][key], hours)?.modelHa) + ' ha').join(' | ')} |`);
  lines.push('', '## Shape and direction against the final scar', '', `At the reference time of each fire (the last timed report). "Scar covered" is the share of the EFFIS scar the model has reached; "inside scar" is the share of the modelled area that lies on the scar; the direction error is the angle between the bearings from the start to the centre of the scar and to the centre of the modelled area. Where the start is inferred from the scar, agreement in direction is partly built in.`, '',
    '| Fire | Reference time | Base before: covered / inside / direction | Base after | Unfavourable before | Unfavourable after | Base reaches the scar area, before → after |', '| --- | ---: | --- | --- | --- | --- | --- |');
  for (const fire of output.fires) {
    const text = (set, key) => { const item = at(fire[set][key], fire.referenceHours); return `${percent(item.scarCovered)} / ${percent(item.modelInsideScar)} / ${item.directionErrorDeg === null ? '–' : item.directionErrorDeg + '°'}`; };
    const reach = set => fire[set].base.minutesToScarArea ? `after ${(fire[set].base.minutesToScarArea / 60).toFixed(1)} h` : `not within ${fire.horizonHours} h`;
    lines.push(`| ${fire.name} | ${fire.referenceHours} h | ${text('before', 'base')} | ${text('after', 'base')} | ${text('before', 'worst')} | ${text('after', 'worst')} | ${reach('before')} → ${reach('after')} |`);
  }
  lines.push('', `Inputs: weather from the Open-Meteo historical archive (reanalysis, hourly); elevation from Terrain Tiles; land cover from the OpenFreeMap tile set \`${output.landCoverTiles}\`, which is the map of today and not of the fire year; scars from EFFIS. Runs that reach the edge of the 20 km model area are cut off there: ${output.fires.flatMap(fire => ['before', 'after'].flatMap(set => fire[set].worst.reachedEdge ? [`${fire.name} (unfavourable ${set})`] : [])).join(', ') || 'none'}.`, '');
  return lines.join('\n');
}

(async () => {
  if (option('--fire')) {
    const fireCase = catalogue.fires.find(item => item.id === option('--fire'));
    if (!fireCase) throw new Error('Unknown fire id');
    printFire(await runFire(fireCase, [...SETS.before.map(item => ({...item, key: item.key + '_before'})), ...SETS.after]));
    return;
  }
  if (option('--sweep')) {
    const sweep = require('./sweep.cjs'), everything = option('--sweep') === 'all';
    const text = await sweep.run(catalogue, runFire, everything ? null : 'tuning');
    if (!everything) fs.writeFileSync(path.join(__dirname, 'SWEEP.txt'), text);
    console.log(text);
    return;
  }
  const fires = [];
  for (const fireCase of catalogue.fires) {
    const sets = {};
    for (const [name, list] of Object.entries(SETS)) sets[name] = await runFire(fireCase, list);
    const {scenarios: _, ...shared} = sets.after, observations = (fireCase.observations || []).map(item => ({...item, before: {}, after: {}}));
    for (const item of observations) for (const set of ['before', 'after']) for (const key of ['base', 'worst']) item[set][key] = {ha: at(sets[set].scenarios[key], item.hours).modelHa};
    fires.push({...shared, startBasis: fireCase.startBasis, suppression: fireCase.suppression ?? null, officialSource: fireCase.officialSource ?? null, referenceHours: fireCase.spreadHours, spreadBasis: fireCase.spreadBasis ?? null, observations, before: sets.before.scenarios, after: sets.after.scenarios});
    printFire({...sets.after, scenarios: {base_before: sets.before.scenarios.base, base_after: sets.after.scenarios.base, worst_before: sets.before.scenarios.worst, worst_after: sets.after.scenarios.worst}});
  }
  const summary = {};
  for (const set of ['before', 'after']) { summary[set] = {}; for (const key of ['base', 'worst']) summary[set][key] = {tuning: observationError(fires, set, key, 'tuning'), test: observationError(fires, set, key, 'test')}; }
  const template = path.join(lib.CACHE, 'openfreemap', 'template.txt');
  const output = {generatedAt: new Date().toISOString(), landCoverTiles: fs.existsSync(template) ? fs.readFileSync(template, 'utf8').trim().replace('https://tiles.openfreemap.org/', '').replace('/{z}/{x}/{y}.pbf', '') : null,
    scenarios: {before: SETS.before, after: SETS.after}, summary, fires};
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(output, null, 1) + '\n');
  fs.writeFileSync(path.join(__dirname, 'RESULTS.md'), report(output));
  console.log('\nWrote validation/hindcast/results.json and RESULTS.md');
})().catch(error => { console.error(error); process.exit(1); });
