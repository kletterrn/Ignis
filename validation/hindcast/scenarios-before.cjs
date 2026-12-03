/* Earlier scenario definitions, kept so the hindcast can report how each change moved the figures.
   BASE / WORST: as first published with the spread model (commit 2de19a1, 1 December 2026).
   PREVIOUS: as shipped on 1 December 2026 after the first hindcast (commit 2ce9ce1): fuel model 2
   for conifer forest, no barriers narrower than a cell, no spotting.
   MAIN: as shipped on 3 December 2026 (commit b0e696e): barriers including ditches and drains,
   surface spotting in the unfavourable scenario, CORINE forest type, fixed live fuel moisture.
   Not used by the dashboard. */
'use strict';
module.exports = {
  BASE: {key: 'base', fuels: {1: 1, 2: 1, 3: 5, 4: 8, 5: 9}, shelteredFactor: .2, live: {herb: 90, woody: 100}, drier: 0, gustShare: 0, offsets: [0], crown: null},
  WORST: {key: 'worst', fuels: {1: 1, 2: 1, 3: 5, 4: 9, 5: 10}, shelteredFactor: .3, live: {herb: 60, woody: 80}, drier: 2, gustShare: .5, offsets: [-20, 0, 20], crown: {models: [10], canopyBaseM: 2, foliarMoisture: 100}},
  MAIN: {
    BASE: {key: 'base', fuels: {1: 1, 2: 1, 3: 5, 4: 8, 5: 2}, shelteredFactor: .2, live: {herb: 90, woody: 100}, drier: 0, gustShare: 0, offsets: [0], crown: null, barriers: true, spotting: null, forestMap: true},
    WORST: {key: 'worst', fuels: {1: 1, 2: 1, 3: 5, 4: 9, 5: 2}, shelteredFactor: .3, live: {herb: 60, woody: 80}, drier: 2, gustShare: .25, offsets: [-20, 0, 20], crown: {models: [2], canopyBaseM: 2, foliarMoisture: 100}, barriers: true, spotting: {coverHeightM: {2: 15, 8: 15, 9: 15, 10: 15}, delayMin: 10}, forestMap: true}
  },
  PREVIOUS: {
    BASE: {key: 'base', fuels: {1: 1, 2: 1, 3: 5, 4: 8, 5: 2}, shelteredFactor: .2, live: {herb: 90, woody: 100}, drier: 0, gustShare: 0, offsets: [0], crown: null},
    WORST: {key: 'worst', fuels: {1: 1, 2: 1, 3: 5, 4: 9, 5: 2}, shelteredFactor: .3, live: {herb: 60, woody: 80}, drier: 2, gustShare: .25, offsets: [-20, 0, 20], crown: {models: [2], canopyBaseM: 2, foliarMoisture: 100}}
  }
};
