#!/usr/bin/env node
/* Runs the hindcast for the fires in fires.json and writes results.json and RESULTS.md.

     node validation/hindcast/run.cjs                 all fires, four generations of scenario definitions
     node validation/hindcast/run.cjs --fire <id>     one fire, printed only
     node validation/hindcast/run.cjs --steps         each change of 3 December 2026 on its own, tuning fires (writes STEPS.md)
     node validation/hindcast/run.cjs --sweep         candidate definitions of 1 December on the tuning fires (writes SWEEP.txt)
     node validation/hindcast/run.cjs --only <ids>    some fires, printed only

   Inputs follow PROTOCOL.md: start at the earlier of the documented outbreak and the first satellite
   detection on the scar, forest of the fire year where CORINE 2018 shows it, vegetation composite ended
   before the start. Downloads are cached under data/hindcast-cache (not in git); weather, perimeters,
   detections and vegetation of the fire set are kept in validation/hindcast/inputs. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const lib = require('./lib.cjs');
const before = require('./scenarios-before.cjs');
const {BASE, WORST} = lib.scenarios;

const args = process.argv.slice(2), option = name => { const at = args.indexOf(name); return at < 0 ? null : args[at + 1] ?? true; };
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, 'fires.json'), 'utf8'));
// first: first published (2de19a1); 1 Dec: after the first comparison (2ce9ce1); 3 Dec: barriers, spotting,
// CORINE (b0e696e, main before this work); now: as shipped.
const SETS = {before: [before.BASE, before.WORST], previous: [before.PREVIOUS.BASE, before.PREVIOUS.WORST], main: [before.MAIN.BASE, before.MAIN.WORST], after: [BASE, WORST]};
const SET_NAMES = {before: 'first', previous: '1 Dec', main: '3 Dec', after: 'now'};
const evaluateHours = fireCase => [...new Set([1, 3, 6, 12, fireCase.spreadHours, ...(fireCase.observations || []).map(item => item.hours)].filter(Boolean))].sort((a, b) => a - b);
const horizonOf = fireCase => Math.ceil(Math.max(...evaluateHours(fireCase)));
const at = (scenario, hours) => scenario.at.find(item => Math.abs(item.minutes - hours * 60) < 1);
const round = (value, digits = 2) => value === null || value === undefined || !Number.isFinite(value) ? null : Math.round(value * 10 ** digits) / 10 ** digits;

async function runFire(fireCase, list, options = {}) {
  const {result} = await lib.hindcast(fireCase, list, {horizonHours: horizonOf(fireCase), evaluateHours: evaluateHours(fireCase), ...options});
  return result;
}
const pad = (value, width) => String(value ?? '–').padStart(width);
function printFire(result) {
  const w = result.weather;
  console.log(`\n${result.name} [${result.role}] · scar ${result.scar.effisHa} ha (official ${result.scar.officialHa ?? '?'}) · wind ${w.windKmh} km/h, gusts ${w.gustKmh}, towards ${w.windToDeg}° · ${w.tempC} °C, ${w.humidity} % · fine fuel ${w.fineFuelMoistureStart} % · greenness ${result.vegetation?.greenness ?? '–'}`);
  console.log(`  start ${result.startUtc} (${result.startRule}${result.startShiftMin ? `, ${result.startShiftMin} min before the documented outbreak` : ''}) at ${result.ignition.lon}, ${result.ignition.lat} (${result.ignition.basis})`);
  for (const [key, scenario] of Object.entries(result.scenarios)) {
    console.log(`  ${key.padEnd(14)} head ${pad(scenario.headRateStartMPerMin, 5)} m/min${scenario.crownFire ? ' crown' : '      '} · ` + scenario.at.map(item => `${Math.round(item.minutes / 6) / 10} h ${pad(item.modelHa, 7)} ha (covers ${pad(item.scarCovered, 4)}, inside ${pad(item.modelInsideScar, 4)})`).join(' · ') + ` · scar area after ${scenario.minutesToScarArea ?? '>' + result.horizonHours * 60} min${scenario.reachedEdge ? ' · reached grid edge' : ''}${scenario.suppressed ? ` · contained ${scenario.suppressed.containedMin ?? 'not'} min` : ''}${scenario.crownSpots ? ` · crown spots ${scenario.crownSpots}` : ''}`);
  }
}

// ---- measures ----------------------------------------------------------------------------------
// Error of the modelled area at the timed reports: every fire counts the same.
function observationError(fires, pick) {
  const perFire = fires.filter(fire => fire.observations.length).map(fire => fire.observations.map(item => Math.log(Math.max(pick(item), .01) / item.ha)));
  if (!perFire.length) return null;
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length, all = perFire.flat();
  const absolute = mean(perFire.map(values => mean(values.map(Math.abs)))), bias = mean(perFire.map(mean));
  return {fires: perFire.length, observations: all.length, meanAbsLog: round(absolute), typicalFactor: round(Math.exp(absolute)), meanLog: round(bias), biasFactor: round(Math.exp(bias)),
    withinFactor2: all.filter(value => Math.abs(value) <= Math.log(2)).length, withinFactor3: all.filter(value => Math.abs(value) <= Math.log(3)).length, above: all.filter(value => value > 0).length};
}
// Share of dated detections reached by the overpass, over all detections of the fires (and within 3 h).
function detectionShare(fires, key) {
  let all = 0, hit = 0, early = 0, earlyHit = 0;
  for (const fire of fires) for (const pass of fire.progression || []) {
    const share = pass[key]?.reachedShare;
    if (share === undefined || share === null) continue;
    all += pass.count; hit += share * pass.count;
    if (pass.hours <= 3) { early += pass.count; earlyHit += share * pass.count; }
  }
  return {detections: all, reached: round(all ? hit / all : null), early, earlyReached: round(early ? earlyHit / early : null)};
}
// Groups for the measures: verified fires by role; collected fires whose sources could not be checked
// form their own group and count toward nothing.
const groupOf = fire => fire.verified === false ? 'unverified' : fire.role;
const GROUPS = ['tuning', 'control', 'unverified'];
function slice(fires) {
  const base = observationError(fires, item => item.after.base.ha), worst = observationError(fires, item => item.after.worst.ha), seen = detectionShare(fires, 'worst');
  return {fires: fires.length, observations: base?.observations ?? 0, baseTypical: base?.typicalFactor ?? null, baseBias: base?.biasFactor ?? null, baseWithin2: base?.withinFactor2 ?? null,
    baseWithin2Share: base ? round(base.withinFactor2 / base.observations) : null, worstAboveShare: worst ? round(worst.above / worst.observations) : null, worstDetections: seen.detections, worstDetectionShare: seen.reached};
}
function summarise(fires) {
  const summary = {}, roles = GROUPS.filter(role => fires.some(fire => groupOf(fire) === role)), inRole = role => fires.filter(fire => groupOf(fire) === role);
  for (const set of Object.keys(SETS)) {
    summary[set] = {};
    for (const key of ['base', 'worst']) summary[set][key] = Object.fromEntries(roles.map(role => [role, observationError(inRole(role).filter(fire => fire[set]), item => item[set][key].ha)]));
  }
  summary.suppressed = Object.fromEntries(roles.map(role => [role, observationError(inRole(role), item => item.after.suppressed.ha)]));
  summary.detections = Object.fromEntries(roles.map(role => [role, {base3dec: detectionShare(inRole(role), 'base3dec'), worst3dec: detectionShare(inRole(role), 'worst3dec'), base: detectionShare(inRole(role), 'base'), worst: detectionShare(inRole(role), 'worst')}]));
  // The published criteria (SPREAD_MODEL.md), evaluated on each group; only verified `control` fires count.
  summary.criteria = Object.fromEntries(roles.map(role => {
    const list = inRole(role), base = summary.after.base[role], worst = summary.after.worst[role], seen = summary.detections[role].worst;
    const types = new Set(list.flatMap(fire => fire.fuelTypes || []));
    return [role, {fires: list.length, documentedPlace: list.filter(fire => !fire.ignition.basis.startsWith('inferred')).length, documentedPlaceFuelTypes: [...new Set(list.filter(fire => !fire.ignition.basis.startsWith('inferred')).flatMap(fire => fire.fuelTypes || []))], fuelTypes: [...types],
      baseWithin2: base ? `${base.withinFactor2} of ${base.observations}` : null, baseWithin2Share: base ? round(base.withinFactor2 / base.observations) : null, baseBias: base?.biasFactor ?? null,
      worstAboveShare: worst ? round(worst.above / worst.observations) : null, worstDetectionShare: seen.reached, worstDetectionShareFirst3h: seen.earlyReached}];
  }));
  // Breakdown of the definitions as shipped, per group: by origin of the entry and by fuel.
  summary.breakdown = [];
  for (const role of roles) {
    const list = inRole(role);
    for (const [label, test] of [['researched by hand (before 3 Dec 2026)', fire => !fire.collected], ['collected, United States', fire => fire.collected && fire.region === 'US'], ['collected, Europe', fire => fire.collected && fire.region === 'EU']]) {
      const part = list.filter(test);
      if (part.length) summary.breakdown.push({group: role, by: 'origin', label, ...slice(part)});
    }
    for (const fuel of [...new Set(list.flatMap(fire => fire.fuelTypes || []))].sort()) summary.breakdown.push({group: role, by: 'fuel', label: fuel, ...slice(list.filter(fire => (fire.fuelTypes || []).includes(fuel)))});
  }
  return summary;
}

// ---- report ------------------------------------------------------------------------------------
function reportHand(output) {
  const lines = [], number = value => value === null || value === undefined ? '–' : new Intl.NumberFormat('en-US', {maximumFractionDigits: value < 10 ? 1 : 0}).format(value), percent = value => value === null || value === undefined ? '–' : Math.round(value * 100) + ' %';
  const ratio = value => !Number.isFinite(value) ? '–' : value >= 10 ? '×' + Math.round(value) : '×' + (Math.round(value * 100) / 100);
  const sets = Object.keys(SET_NAMES), roles = ['tuning', 'control'].filter(role => output.fires.some(fire => fire.role === role));
  lines.push('# Hindcast results', '', `Generated ${output.generatedAt.slice(0, 10)} by \`node validation/hindcast/run.cjs\`; do not edit by hand. Protocol: [PROTOCOL.md](PROTOCOL.md); method, sources and limits: [README.md](README.md); discussion: [VALIDATION.md](../../VALIDATION.md).`, '',
    'Every figure except the suppression column compares the **unsuppressed** model with a fire that was fought, at least in part. Four generations of scenario definitions run on the same inputs: **first** as first published (commit 2de19a1), **1 Dec** after the first comparison (2ce9ce1: conifer forest as fuel model 2), **3 Dec** as on `main` before this round (b0e696e: barriers, surface spotting, CORINE forest type), and **now** as shipped (ditches and drains no longer barriers, live fuel from satellite greenness, curing, spotting from torching trees). *Tuning* fires may be used to choose definitions; *control* fires never are and were run once with frozen definitions.', '');
  lines.push('## Published criteria, evaluated', '', 'From SPREAD_MODEL.md, "When the label could change". Only control fires count; tuning fires are shown for comparison.', '',
    '| Criterion | Needed | ' + roles.map(role => role === 'control' ? 'Control fires (counts)' : 'Tuning fires (for comparison)').join(' | ') + ' |', '| --- | --- | ' + roles.map(() => '---').join(' | ') + ' |');
  const c = role => output.summary.criteria[role];
  lines.push(`| Independent fires | ≥ 20 control fires, each with documented start time and place; pine, broadleaf, heath and grass | ${roles.map(role => `${c(role).fires} fires, ${c(role).documentedPlace} with documented place; fuels: ${c(role).fuelTypes.join(', ') || '–'}`).join(' | ')} |`);
  lines.push(`| Base area | ≥ 2/3 of timed reports within ×2, bias 0.5-2 | ${roles.map(role => `${c(role).baseWithin2} (${percent(c(role).baseWithin2Share)}), bias ${c(role).baseBias}`).join(' | ')} |`);
  lines.push(`| Outer bound | unfavourable reaches ≥ 90 % of dated detections by the overpass and exceeds ≥ 90 % of reported areas | ${roles.map(role => `detections ${percent(c(role).worstDetectionShare)} (first 3 h ${percent(c(role).worstDetectionShareFirst3h)}); above ${percent(c(role).worstAboveShare)} of reports`).join(' | ')} |`);
  lines.push('| Progression | ≥ 5 fires with mapped perimeters over time | none available | none available |'.split(' | ').slice(0, 2 + roles.length).join(' | ') + (roles.length === 1 ? ' |' : ''));
  lines.push('', '## Fires', '', '| Fire | Set | Documented outbreak (UTC) | Model start (UTC) | Start location | EFFIS scar | Official area | Greenness | Weather over the run (reanalysis) |', '| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |');
  for (const fire of output.fires) lines.push(`| ${fire.name} | ${fire.role}${fire.previousRole ? ` (was ${fire.previousRole})` : ''} | ${fire.startDocumentedUtc.slice(0, 16).replace('T', ' ')} | ${fire.startShiftMin ? `${fire.startUtc.slice(0, 16).replace('T', ' ')} (satellite, ${fire.startShiftMin} min earlier)` : 'same'} | ${fire.ignition.basis.startsWith('inferred') ? `inferred: upwind end of the scar (${fire.ignition.lat}, ${fire.ignition.lon})` : 'documented'} | ${number(fire.scar.effisHa)} ha | ${number(fire.scar.officialHa)} ha | ${fire.vegetation ? `${fire.vegetation.greenness} (composite ${fire.vegetation.composite})` : '–'} | wind ${fire.weather.windKmh} km/h, gusts ${fire.weather.gustKmh} km/h, ${fire.weather.tempC} °C, ${fire.weather.humidity} % |`);
  lines.push('', '## Modelled area at the times for which an area was reported', '', 'Model area in hectares, and in brackets the factor between model and report (below 1: the model burned less). "With fire-fighting" is the base scenario now with the fixed standard response (two engines after 15 minutes, six more after an hour; README.md); it is not part of any criterion.', '',
    `| Fire | Set | Time after model start | Reported | ${sets.map(set => 'Base ' + SET_NAMES[set]).join(' | ')} | With fire-fighting, now | ${sets.map(set => 'Unfavourable ' + SET_NAMES[set]).join(' | ')} |`, `| --- | --- | ---: | ---: | ${sets.map(() => '---:').join(' | ')} | ---: | ${sets.map(() => '---:').join(' | ')} |`);
  for (const fire of output.fires) for (const item of fire.observations) {
    const cell = (set, key) => `${number(item[set][key].ha)} (${ratio(item[set][key].ha / item.ha)})`;
    lines.push(`| ${fire.name} | ${fire.role} | ${item.hours} h | ${number(item.ha)} ha | ${sets.map(set => cell(set, 'base')).join(' | ')} | ${number(item.after.suppressed.ha)} (${ratio(item.after.suppressed.ha / item.ha)}) | ${sets.map(set => cell(set, 'worst')).join(' | ')} |`);
  }
  lines.push('', 'What was reported, and by whom:', '');
  for (const fire of output.fires) for (const item of fire.observations) lines.push(`- ${fire.name}, ${item.hours} h${item.documentedHours !== undefined ? ` (${item.documentedHours} h after the documented outbreak)` : ''}: ${item.basis}.`);
  lines.push('', '## Error of the modelled area', '', 'Mean absolute logarithmic error over the timed reports, every fire weighted equally; the "typical factor" is its exponential (2 means: off by a factor of two, in either direction). The bias factor is above 1 when the model burns more than was reported.', '',
    `| Scenario | Fires | Reports | Typical factor ${sets.map(set => SET_NAMES[set]).join(' → ')} | Bias factor ${sets.map(set => SET_NAMES[set]).join(' → ')} | Within ×2, ${sets.map(set => SET_NAMES[set]).join(' → ')} | Within ×3, ${sets.map(set => SET_NAMES[set]).join(' → ')} | Reports the model exceeds, now |`, '| --- | --- | ---: | --- | --- | --- | --- | ---: |');
  for (const [key, name] of [['base', 'Base'], ['worst', 'Unfavourable']]) for (const role of roles) {
    const rows = sets.map(set => output.summary[set][key][role]);
    if (rows[0]) lines.push(`| ${name} | ${role} | ${rows[0].observations} | ${rows.map(row => row.typicalFactor).join(' → ')} | ${rows.map(row => row.biasFactor).join(' → ')} | ${rows.map(row => row.withinFactor2).join(' → ')} of ${rows[0].observations} | ${rows.map(row => row.withinFactor3).join(' → ')} of ${rows[0].observations} | ${rows.at(-1).above} of ${rows[0].observations} |`);
  }
  for (const role of roles) { const row = output.summary.suppressed[role]; if (row) lines.push(`| With fire-fighting (now) | ${role} | ${row.observations} | ${row.typicalFactor} | ${row.biasFactor} | ${row.withinFactor2} of ${row.observations} | ${row.withinFactor3} of ${row.observations} | ${row.above} of ${row.observations} |`); }
  lines.push('', '## Area by model hour', '', '| Fire | Scenario | 1 h | 3 h | 6 h | 12 h |', '| --- | --- | ---: | ---: | ---: | ---: |');
  for (const fire of output.fires) for (const key of ['base', 'worst']) for (const set of ['main', 'after'])
    lines.push(`| ${fire.name} | ${key === 'base' ? 'Base' : 'Unfavourable'} ${SET_NAMES[set]} | ${[1, 3, 6, 12].map(hours => number(at(fire[set][key], hours)?.modelHa) + ' ha').join(' | ')} |`);
  lines.push('', '## Shape and direction against the final scar', '', 'At the reference time of each fire (the last timed report). "Scar covered" is the share of the EFFIS scar the model has reached; "inside scar" is the share of the modelled area that lies on the scar; the direction error is the angle between the bearings from the start to the centre of the scar and to the centre of the modelled area. Where the start is inferred from the scar, agreement in direction is partly built in.', '',
    '| Fire | Reference time | Base 3 Dec: covered / inside / direction | Base now | Unfavourable 3 Dec | Unfavourable now | Base reaches the scar area, 3 Dec → now | Contained with fire-fighting |', '| --- | ---: | --- | --- | --- | --- | --- | --- |');
  for (const fire of output.fires) {
    const text = (set, key) => { const item = at(fire[set][key], fire.referenceHours); return `${percent(item.scarCovered)} / ${percent(item.modelInsideScar)} / ${item.directionErrorDeg === null ? '–' : item.directionErrorDeg + '°'}`; };
    const reach = set => fire[set].base.minutesToScarArea ? `after ${(fire[set].base.minutesToScarArea / 60).toFixed(1)} h` : `not within ${fire.horizonHours} h`;
    const contained = fire.after.base.suppressed?.containedMin;
    lines.push(`| ${fire.name} | ${fire.referenceHours} h | ${text('main', 'base')} | ${text('after', 'base')} | ${text('main', 'worst')} | ${text('after', 'worst')} | ${reach('main')} → ${reach('after')} | ${contained ? `after ${(contained / 60).toFixed(1)} h` : 'not within the run'} |`);
  }
  const timed = output.fires.filter(fire => fire.progression?.length);
  if (timed.length) {
    lines.push('', '## Timing against dated satellite detections', '', 'Each satellite overpass that detected the fire (NASA FIRMS yearly country files: MODIS about 1 km, VIIRS S-NPP 375 m) marks places the fire had reached by then. Only detections on or within 500 m of the EFFIS scar are used; a detection that set the model start (PROTOCOL.md) is not counted. "Reached" is the share of those detections the model has reached, within half a pixel, by the time of the overpass; the lag is the median time by which the model arrives after the overpass (negative: before; "never" when the model does not get there within the run). A detection marks heat somewhere within its pixel, possibly burning-out ground behind the front, and a fire that was fought can be detected where an unsuppressed model would long have passed.', '');
    lines.push('| Set | Detections | Base reached, 3 Dec → now | Unfavourable reached, 3 Dec → now | Of them in the first 3 h | Base, first 3 h | Unfavourable, first 3 h, 3 Dec → now |', '| --- | ---: | --- | --- | ---: | --- | --- |');
    for (const role of roles) { const d = output.summary.detections[role]; lines.push(`| ${role} | ${d.worst.detections} | ${percent(d.base3dec.reached)} → ${percent(d.base.reached)} | ${percent(d.worst3dec.reached)} → ${percent(d.worst.reached)} | ${d.worst.early} | ${percent(d.base3dec.earlyReached)} → ${percent(d.base.earlyReached)} | ${percent(d.worst3dec.earlyReached)} → ${percent(d.worst.earlyReached)} |`); }
    lines.push('', '| Fire | Overpass (UTC) | Sensor | Hours after model start | Detections | Reached by base, 3 Dec → now | Reached by unfavourable, 3 Dec → now | Median lag of base now (h) |', '| --- | --- | --- | ---: | ---: | --- | --- | ---: |');
    for (const fire of timed) for (const pass of fire.progression) lines.push(`| ${fire.name} | ${pass.time.slice(0, 16).replace('T', ' ')} | ${pass.product === 'modis' ? 'MODIS' : 'VIIRS'} | ${pass.hours} | ${pass.count} | ${percent(pass.base3dec.reachedShare)} → ${percent(pass.base.reachedShare)} | ${percent(pass.worst3dec.reachedShare)} → ${percent(pass.worst.reachedShare)} | ${pass.base.medianLagHours ?? 'never'} |`);
  }
  if (output.sensitivity?.length) {
    lines.push('', '## Sensitivity: station wind instead of reanalysis', '', 'Wind speed, direction and gusts from a nearby DWD station (hourly means of 10-minute values, the highest gust of the hour) replace the reanalysis; temperature and humidity stay. Definitions as shipped now. Not part of the error table above.', '',
      '| Fire | Station | Time after model start | Reported | Base, reanalysis → station | Unfavourable, reanalysis → station |', '| --- | --- | ---: | ---: | --- | --- |');
    for (const item of output.sensitivity) for (const row of item.observations) {
      const fire = output.fires.find(entry => entry.id === item.id), reported = fire.observations.find(entry => entry.hours === row.hours);
      lines.push(`| ${item.name} | ${item.station} | ${row.hours} h | ${number(row.ha)} ha | ${number(reported.after.base.ha)} → ${number(row.base)} ha (${ratio(row.base / row.ha)}) | ${number(reported.after.worst.ha)} → ${number(row.worst)} ha (${ratio(row.worst / row.ha)}) |`);
    }
  }
  lines.push('', `Inputs: weather from the Open-Meteo historical archive (reanalysis, hourly); elevation from Terrain Tiles; land cover from the OpenFreeMap tile set \`${output.landCoverTiles}\` (today's map; in Germany forest of the fire year from CORINE 2018 where today's map shows heath, scrub or grass); vegetation greenness from NASA GIBS MODIS NDVI composites ended before the start; scars from EFFIS. Runs that reach the edge of the 20 km model area are cut off there: ${output.fires.flatMap(fire => sets.flatMap(set => fire[set].worst.reachedEdge ? [`${fire.name} (unfavourable ${SET_NAMES[set]})`] : [])).join(', ') || 'none'}.`, '');
  return lines.join('\n');
}

// The full report: criteria on every fire (definitions as shipped), then the 22 fires researched by
// hand with all four generations of definitions, as before the collection.
const fmt = {number: value => value === null || value === undefined ? '–' : new Intl.NumberFormat('en-US', {maximumFractionDigits: value < 10 ? 1 : 0}).format(value),
  percent: value => value === null || value === undefined ? '–' : Math.round(value * 100) + ' %', ratio: value => !Number.isFinite(value) ? '–' : value >= 10 ? '×' + Math.round(value) : '×' + (Math.round(value * 100) / 100)};
const GROUP_LABEL = {control: 'Control, verified (counts)', tuning: 'Tuning, verified (for comparison)', unverified: 'Unverified (counts for nothing)'};
function report(output) {
  const {percent} = fmt, roles = GROUPS.filter(role => output.summary.criteria[role]), c = role => output.summary.criteria[role];
  const hand = output.fires.filter(fire => !fire.collected), collected = output.fires.filter(fire => fire.collected);
  const lines = ['# Hindcast results', '', `Generated ${output.generatedAt.slice(0, 10)} by \`node validation/hindcast/run.cjs\`; do not edit by hand. Protocol: [PROTOCOL.md](PROTOCOL.md) and, for the collected fires, [PROTOCOL-EXPANSION.md](PROTOCOL-EXPANSION.md); collection: [COLLECTION.md](COLLECTION.md); method, sources and limits: [README.md](README.md); discussion: [VALIDATION.md](../../VALIDATION.md). Every fire, report by report: [RESULTS-FIRES.md](RESULTS-FIRES.md).`, '',
    `${output.fires.length + (output.failed || []).length} fires in \`fires.json\`: ${hand.length} researched by hand before 3 December 2026 and ${collected.length + (output.failed || []).length} collected with Claude from the US and European fire registers (COLLECTION.md); ${(output.failed || []).length} of the collected fires could not be run (listed at the end of this section). Every figure in this section uses the scenario definitions as shipped (\`static/scenarios.js\`, unchanged since commit bd4c24f) and compares the **unsuppressed** model with fires that were fought. *Verified* means the outbreak time and at least one timed area report were found on the cited source by the collector's check; unverified fires are run and shown, but count toward nothing.`, '',
    '## Published criteria, evaluated on every fire', '', 'From SPREAD_MODEL.md, "When the label could change". Only verified control fires count; tuning and unverified fires are shown for comparison.', '',
    '| Criterion | Needed | ' + roles.map(role => GROUP_LABEL[role]).join(' | ') + ' |', '| --- | --- | ' + roles.map(() => '---').join(' | ') + ' |',
    `| Independent fires | ≥ 20 control fires, each with documented start time and place; pine, broadleaf, heath and grass | ${roles.map(role => `${c(role).fires} fires, ${c(role).documentedPlace} with documented place (fuels of those: ${c(role).documentedPlaceFuelTypes.join(', ') || '–'}); all fuels: ${c(role).fuelTypes.join(', ') || '–'}`).join(' | ')} |`,
    `| Base area | ≥ 2/3 of timed reports within ×2, bias 0.5-2 | ${roles.map(role => `${c(role).baseWithin2} (${percent(c(role).baseWithin2Share)}), bias ${c(role).baseBias}`).join(' | ')} |`,
    `| Outer bound | unfavourable reaches ≥ 90 % of dated detections by the overpass and exceeds ≥ 90 % of reported areas | ${roles.map(role => `detections ${percent(c(role).worstDetectionShare)} (first 3 h ${percent(c(role).worstDetectionShareFirst3h)}); above ${percent(c(role).worstAboveShare)} of reports`).join(' | ')} |`,
    `| Progression | ≥ 5 fires with mapped perimeters over time | ${roles.map(() => 'none available').join(' | ')} |`, '',
    '## By origin and fuel', '', 'Definitions as shipped. A fire with two fuels counts in both rows. Typical factor: exponential of the mean absolute log ratio model / report, every fire weighted equally; bias above 1: the model burns more than reported.', '',
    '| Group | By | Slice | Fires | Reports | Base: typical factor | Base: bias | Base: within ×2 | Unfavourable above report | Detections reached by unfavourable |', '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const row of output.summary.breakdown) lines.push(`| ${row.group} | ${row.by} | ${row.label} | ${row.fires} | ${row.observations} | ${row.baseTypical ?? '–'} | ${row.baseBias ?? '–'} | ${row.baseWithin2 ?? '–'} (${percent(row.baseWithin2Share)}) | ${percent(row.worstAboveShare)} | ${percent(row.worstDetectionShare)} of ${row.worstDetections} |`);
  if ((output.failed || []).length) {
    lines.push('', '## Collected fires that could not be run', '', '| Fire | Role | Verified | Reason |', '| --- | --- | --- | --- |');
    for (const item of output.failed) lines.push(`| ${item.name} | ${item.role} | ${item.verified ? 'yes' : 'no'} | ${item.error.replace(/\|/g, '/')} |`);
  }
  const handText = reportHand({...output, fires: hand, summary: summarise(hand)}).split('\n').slice(3);
  lines.push('', '## The fires researched by hand, four generations of definitions', '', ...handText.map(line => line.startsWith('#') ? '#' + line : line));
  return lines.join('\n');
}
function reportFires(output) {
  const {number, ratio} = fmt, lines = ['# Hindcast results, fire by fire', '', `Generated ${output.generatedAt.slice(0, 10)} by \`node validation/hindcast/run.cjs\`; do not edit by hand. Summary and criteria: [RESULTS.md](RESULTS.md). Definitions as shipped; "base" and "unfavourable" are the unsuppressed scenarios. Hours count from the model start (PROTOCOL.md rule 1). The source of each report is in \`fires.json\` and, for collected fires, in \`collect/research/<id>.json\`.`, ''];
  for (const role of GROUPS) {
    const list = output.fires.filter(fire => groupOf(fire) === role);
    if (!list.length) continue;
    lines.push(`## ${GROUP_LABEL[role]}: ${list.length} fires`, '', '| Fire | Origin | Fuel | Start place | Scar | Hours | Reported | Base (factor) | Unfavourable (factor) | Report verified |', '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |');
    for (const fire of list) for (const item of fire.observations) lines.push(`| ${fire.name} | ${fire.collected ? (fire.region === 'US' ? 'US register' : 'EFFIS') : 'by hand'} | ${(fire.fuelTypes || []).join(', ')} | ${fire.ignition.basis.startsWith('inferred') ? 'inferred' : 'documented'} | ${number(fire.scar.effisHa)} ha | ${item.hours} | ${number(item.ha)} ha | ${number(item.after.base.ha)} (${ratio(item.after.base.ha / item.ha)}) | ${number(item.after.worst.ha)} (${ratio(item.after.worst.ha / item.ha)}) | ${item.verified === false ? 'no' : 'yes'} |`);
    lines.push('');
  }
  return lines.join('\n');
}

// ---- each change on its own (tuning fires) ------------------------------------------------------
// From the 3 December state (documented start, today's land cover, main definitions) to now, one change at a time.
async function steps() {
  const MAIN = before.MAIN, now = {BASE, WORST};
  const variant = (base, worst) => [{...base, key: 'base'}, {...worst, key: 'worst'}];
  const list = [
    {name: '3 Dec as published: documented start, today\'s land cover, definitions of 3 Dec', inputs: {startRule: false, preFireForest: false, vegetation: false}, sets: variant(MAIN.BASE, MAIN.WORST)},
    {name: '+ start at the first satellite detection where earlier (PROTOCOL.md rule 1)', inputs: {startRule: true, preFireForest: false, vegetation: false}, sets: variant(MAIN.BASE, MAIN.WORST)},
    {name: '+ forest of the fire year from CORINE 2018 (rule 3)', inputs: {startRule: true, preFireForest: true, vegetation: false}, sets: variant(MAIN.BASE, MAIN.WORST)},
    {name: '+ ditches and drains no longer barriers', inputs: {startRule: true, preFireForest: true, vegetation: false}, sets: variant({...MAIN.BASE, ignoreBarriers: ['ditch', 'drain']}, {...MAIN.WORST, ignoreBarriers: ['ditch', 'drain']})},
    {name: '+ wetland as tall grass (fuel model 3)', inputs: {startRule: true, preFireForest: true, vegetation: false}, sets: variant({...MAIN.BASE, fuels: {...MAIN.BASE.fuels, 6: 3}, ignoreBarriers: ['ditch', 'drain']}, {...MAIN.WORST, fuels: {...MAIN.WORST.fuels, 6: 3}, ignoreBarriers: ['ditch', 'drain']})},
    {name: '+ live fuel moisture and curing from satellite greenness (only drier than the fixed values)', inputs: {startRule: true, preFireForest: true, vegetation: true}, sets: variant({...MAIN.BASE, fuels: {...MAIN.BASE.fuels, 6: 3}, ignoreBarriers: ['ditch', 'drain'], liveFromGreenness: true, greennessShift: 0}, {...MAIN.WORST, fuels: {...MAIN.WORST.fuels, 6: 3}, ignoreBarriers: ['ditch', 'drain'], liveFromGreenness: true, greennessShift: -.2})},
    {name: '+ spotting from torching trees (unfavourable) = now', inputs: {startRule: true, preFireForest: true, vegetation: true}, sets: variant(now.BASE, now.WORST)}
  ];
  const fires = catalogue.fires.filter(fire => fire.role === 'tuning'), rows = [];
  for (const step of list) {
    const results = [];
    for (const raw of fires) {
      const fireCase = step.inputs.startRule ? await lib.prepareCase(raw) : {...raw};
      const result = await runFire(fireCase, step.sets, {preFireForest: step.inputs.preFireForest, vegetation: step.inputs.vegetation, suppression: false});
      results.push({role: raw.role, name: raw.name, ignition: result.ignition, observations: (fireCase.observations || []).map(item => ({...item, after: {base: {ha: at(result.scenarios.base, item.hours).modelHa}, worst: {ha: at(result.scenarios.worst, item.hours).modelHa}}})), progression: result.scenarios.base.progression.map((pass, k) => ({hours: pass.hours, count: pass.count, base: pass, worst: result.scenarios.worst.progression[k]}))});
    }
    const base = observationError(results, item => item.after.base.ha), worst = observationError(results, item => item.after.worst.ha), seen = detectionShare(results, 'worst'), seenBase = detectionShare(results, 'base');
    rows.push({name: step.name, base, worst, seen, seenBase, perFire: results.map(result => `${result.name.replace(/ \(.*$/, '').replace(/ 20\d\d.*$/, '')} ${result.observations.map(item => '×' + round(item.after.base.ha / item.ha)).join('/')}`).join(', ')});
    console.log(step.name, JSON.stringify({base, seen}));
  }
  const lines = ['# Each change on its own, tuning fires', '', `Generated ${new Date().toISOString().slice(0, 10)} by \`node validation/hindcast/run.cjs --steps\`; do not edit by hand. Every change is added to the one above it. Measures as in RESULTS.md; the tuning fires are not independent, so this shows what each change did, not how good the model is.`, '',
    '| Step | Base: typical factor | Base: bias | Base: within ×2 | Unfavourable: above report | Detections reached, base / unfavourable | First 3 h, base / unfavourable |', '| --- | ---: | ---: | ---: | ---: | --- | --- |'];
  for (const row of rows) lines.push(`| ${row.name} | ${row.base.typicalFactor} | ${row.base.biasFactor} | ${row.base.withinFactor2} of ${row.base.observations} | ${row.worst.above} of ${row.worst.observations} | ${Math.round(row.seenBase.reached * 100)} % / ${Math.round(row.seen.reached * 100)} % of ${row.seen.detections} | ${Math.round(row.seenBase.earlyReached * 100)} % / ${Math.round(row.seen.earlyReached * 100)} % of ${row.seen.early} |`);
  lines.push('', 'Base model / report per fire and step:', '');
  for (const row of rows) lines.push(`- ${row.name}: ${row.perFire}`);
  fs.writeFileSync(path.join(__dirname, 'STEPS.md'), lines.join('\n') + '\n');
  console.log('Wrote validation/hindcast/STEPS.md');
}

(async () => {
  if (option('--fire')) {
    const fireCase = await lib.prepareCase(catalogue.fires.find(item => item.id === option('--fire')) || (() => { throw new Error('Unknown fire id'); })());
    printFire(await runFire(fireCase, [...SETS.main.map(item => ({...item, key: item.key + '_3dec'})), ...SETS.after]));
    return;
  }
  if (option('--steps')) return steps();
  if (option('--sweep')) {
    const sweep = require('./sweep.cjs');
    const text = await sweep.run(catalogue, runFire, 'tuning');
    fs.writeFileSync(path.join(__dirname, 'SWEEP.txt'), text);
    console.log(text);
    return;
  }
  const fires = [], failed = [], only = option('--only');
  for (const raw of catalogue.fires.filter(item => !only || only.split(',').includes(item.id))) {
    // Fires collected for the expanded set (collect/) run with the definitions as shipped only; the four
    // generations are compared on the 22 fires researched by hand.
    const runSets = raw.collected ? {after: SETS.after} : SETS;
    let fireCase, sets = {};
    try {
      fireCase = await lib.prepareCase(raw);
      for (const [name, list] of Object.entries(runSets)) sets[name] = await runFire(fireCase, list, {suppression: name === 'after'});
    } catch (error) {
      // A collected fire whose inputs cannot be read (no weather, no burnable cell, perimeter missing) is listed, not run.
      if (!raw.collected) throw error;
      failed.push({id: raw.id, name: raw.name, role: raw.role, verified: raw.verified !== false, error: String(error.message || error).slice(0, 300)});
      console.log(`\n${raw.name}: not run (${String(error.message || error).slice(0, 200)})`);
      continue;
    }
    const {scenarios: _, ...shared} = sets.after, observations = (fireCase.observations || []).map(item => ({...item, before: {}, previous: {}, main: {}, after: {}}));
    for (const item of observations) {
      for (const set of Object.keys(runSets)) for (const key of ['base', 'worst']) item[set][key] = {ha: at(sets[set].scenarios[key], item.hours).modelHa};
      item.after.suppressed = {ha: sets.after.scenarios.base.suppressed.at.find(entry => Math.abs(entry.minutes - item.hours * 60) < 1).modelHa};
      if (raw.collected) { delete item.before; delete item.previous; delete item.main; }
    }
    const entry = {...shared, previousRole: raw.previousRole ?? null, collected: raw.collected === true, verified: raw.verified !== false, region: raw.region ?? 'EU', fuelTypes: raw.fuelTypes ?? [], startBasis: fireCase.startBasis, suppression: fireCase.suppression ?? null, officialSource: fireCase.officialSource ?? null, referenceHours: fireCase.spreadHours, spreadBasis: fireCase.spreadBasis ?? null, observations,
      after: sets.after.scenarios,
      progression: sets.after.scenarios.base.progression.map((pass, k) => ({time: pass.time, product: pass.product, hours: pass.hours, count: pass.count, base: pass, worst: sets.after.scenarios.worst.progression[k], ...(sets.main ? {base3dec: sets.main.scenarios.base.progression[k], worst3dec: sets.main.scenarios.worst.progression[k]} : {})}))};
    if (!raw.collected) Object.assign(entry, {before: sets.before.scenarios, previous: sets.previous.scenarios, main: sets.main.scenarios});
    fires.push(entry);
    if (raw.collected) printFire({...sets.after, scenarios: {base_now: sets.after.scenarios.base, worst_now: sets.after.scenarios.worst}});
    else printFire({...sets.after, scenarios: {base_3dec: sets.main.scenarios.base, base_now: sets.after.scenarios.base, worst_3dec: sets.main.scenarios.worst, worst_now: sets.after.scenarios.worst}});
  }
  // Sensitivity: the same fires with station wind instead of reanalysis wind, where a station is named.
  const sensitivity = [];
  for (const raw of catalogue.fires.filter(item => item.stationWind && (!only || only.split(',').includes(item.id)))) {
    const fireCase = await lib.prepareCase(raw), {result} = await lib.hindcast(fireCase, SETS.after, {horizonHours: horizonOf(fireCase), evaluateHours: evaluateHours(fireCase), stationWind: true, suppression: false});
    sensitivity.push({id: fireCase.id, name: fireCase.name, station: fireCase.stationWind.station, observations: (fireCase.observations || []).map(item => ({hours: item.hours, ha: item.ha, base: at(result.scenarios.base, item.hours).modelHa, worst: at(result.scenarios.worst, item.hours).modelHa}))});
  }
  const summary = summarise(fires);
  if (only) { console.log(JSON.stringify({summary: {after: summary.after, detections: summary.detections, criteria: summary.criteria}, failed, sensitivity}, null, 1)); return; }
  const template = path.join(lib.CACHE, 'openfreemap', 'template.txt');
  const output = {generatedAt: new Date().toISOString(), landCoverTiles: fs.existsSync(template) ? fs.readFileSync(template, 'utf8').trim().replace('https://tiles.openfreemap.org/', '').replace('/{z}/{x}/{y}.pbf', '') : null,
    scenarios: Object.fromEntries(Object.entries(SETS)), forces: lib.scenarios.FORCES, summary, failed, fires, sensitivity};
  // One fire per line: with several hundred fires the file stays usable in a diff.
  const {fires: list, ...head} = output, top = JSON.stringify(head, null, 1);
  fs.writeFileSync(path.join(__dirname, 'results.json'), top.slice(0, -2) + ',\n "fires": [\n' + list.map(fire => JSON.stringify(fire)).join(',\n') + '\n ]\n}\n');
  fs.writeFileSync(path.join(__dirname, 'RESULTS.md'), report(output));
  fs.writeFileSync(path.join(__dirname, 'RESULTS-FIRES.md'), reportFires(output));
  console.log('\nWrote validation/hindcast/results.json, RESULTS.md and RESULTS-FIRES.md');
})().catch(error => { console.error(error); process.exit(1); });
