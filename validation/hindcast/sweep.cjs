/* Candidate definitions for the base scenario, compared on the timed area reports of the fires
   in fires.json. Kept for the record: the choice and its reasons are in README.md.
   Run through `node validation/hindcast/run.cjs --sweep` (tuning fires, writes SWEEP.txt). */
'use strict';
const before = require('./scenarios-before.cjs');

// Conifer forest as needle litter (9), litter with understory (10) or timber with grass (2); wind
// under the canopy at 0.2 or 0.3 of the open wind (model 2 is an open fuel and takes no such
// factor); mean wind or a quarter of the way to the gusts; no crown fire or a canopy base at 1.5, 2 or 3 m.
function candidates() {
  const list = [];
  for (const fuel of [9, 10, 2]) for (const sheltered of fuel === 2 ? [.2] : [.2, .3]) for (const gustShare of [0, .25]) for (const canopyBaseM of [null, 1.5, 2, 3]) {
    list.push({...before.BASE, key: `conifer ${String(fuel).padStart(2)} · canopy wind ${fuel === 2 ? ' – ' : sheltered.toFixed(1)} · gust share ${gustShare.toFixed(2)} · crown base ${canopyBaseM ? canopyBaseM.toFixed(1) + ' m' : 'none '}`, fuels: {...before.BASE.fuels, 5: fuel}, shelteredFactor: sheltered, gustShare,
      crown: canopyBaseM ? {models: [fuel], canopyBaseM, foliarMoisture: 100} : null});
  }
  return list;
}
// Modelled area at each timed report against the reported area.
function score(result, fireCase, key) {
  const scenario = result.scenarios[key];
  return (fireCase.observations || []).map(item => { const at = scenario.at.find(entry => Math.abs(entry.minutes - item.hours * 60) < 1); return {hours: item.hours, observedHa: item.ha, modelHa: at.modelHa, ratio: Math.max(at.modelHa, .01) / item.ha}; });
}
async function run(catalogue, runFire, role) {
  const list = candidates(), fires = catalogue.fires.filter(fire => !role || fire.role === role), table = new Map(list.map(item => [item.key, []]));
  for (const fireCase of fires) {
    const result = await runFire(fireCase, list);
    for (const item of list) table.get(item.key).push({fire: fireCase.name, scores: score(result, fireCase, item.key)});
  }
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const rows = [...table].map(([key, perFire]) => {
    // Every fire counts the same, however many reports it has.
    const errors = perFire.map(entry => mean(entry.scores.map(item => Math.abs(Math.log(item.ratio))))), bias = perFire.map(entry => mean(entry.scores.map(item => Math.log(item.ratio))));
    return {key, error: mean(errors), bias: mean(bias), perFire};
  }).sort((a, b) => a.error - b.error);
  const lines = [`Candidate definitions of the base scenario on: ${fires.map(fire => fire.name).join(', ')}`,
    'Columns: typical factor between model and reported area (exp of the mean absolute log error, every fire weighted equally), bias factor (above 1: model burns more than reported), then model / reported per timed report.',
    'The first published definition is "conifer  9 · canopy wind 0.2 · gust share 0.00 · crown base none".', ''];
  for (const row of rows) lines.push(`${row.key}   ${Math.exp(row.error).toFixed(2).padStart(6)}  ${Math.exp(row.bias).toFixed(2).padStart(5)}   ` + row.perFire.map(entry => entry.fire.split(' ')[0] + ' ' + entry.scores.map(item => `${item.hours} h ×${item.ratio.toFixed(2)}`).join(', ')).join(' | '));
  return lines.join('\n') + '\n';
}
module.exports = {candidates, score, run};
