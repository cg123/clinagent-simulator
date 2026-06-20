// dataSource.js
//
// Single seam between the simulator and whatever produces the SAS log + the
// ground-truth issue list. Today only the synthetic source exists. To add the
// real CDISC Pilot01 artifacts later, implement `cdiscSource` returning the
// same shape and register it here — no UI or reviewer code changes.

import { generateSyntheticLog } from './syntheticLog.js'

export const SOURCES = {
  synthetic: {
    id: 'synthetic',
    label: 'Synthetic CDISC Pilot01 log (planted issues)',
    load: (opts = {}) => generateSyntheticLog(opts.seed),
  },
  // cdisc: {  // <-- future: real CDISC Pilot01 SAS logs
  //   id: 'cdisc',
  //   label: 'Real CDISC Pilot01 artifacts',
  //   load: (opts) => loadCdiscPilot01(opts),
  // },
}

export function loadDataSource(id = 'synthetic', opts = {}) {
  const src = SOURCES[id]
  if (!src) throw new Error(`Unknown data source: ${id}`)
  return src.load(opts)
}
