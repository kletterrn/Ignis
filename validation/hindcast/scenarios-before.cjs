/* Scenario definitions as first published with the spread model (commit 2de19a1, 1 December 2026),
   kept so the hindcast can report "before" figures after the definitions in static/scenarios.js
   change. Not used by the dashboard. */
'use strict';
module.exports = {
  BASE: {key: 'base', fuels: {1: 1, 2: 1, 3: 5, 4: 8, 5: 9}, shelteredFactor: .2, live: {herb: 90, woody: 100}, drier: 0, gustShare: 0, offsets: [0], crown: null},
  WORST: {key: 'worst', fuels: {1: 1, 2: 1, 3: 5, 4: 9, 5: 10}, shelteredFactor: .3, live: {herb: 60, woody: 80}, drier: 2, gustShare: .5, offsets: [-20, 0, 20], crown: {models: [10], canopyBaseM: 2, foliarMoisture: 100}}
};
