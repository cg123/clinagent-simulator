// SK-008 · Escape-rate analysis — normalized skill module.
//
// Same { meta, run } contract as the other skills, but this one is not a race:
// it is an interactive Monte-Carlo analysis of the two-arm correlated-failure
// model. The App routes on meta.kind === 'escape-analysis' to the dashboard
// view instead of the race/scoreboard layout.

import { runEscapeModel, rhoSweep, CALIBRATION } from './model.js'

export const meta = {
  id: 'sk008esc',
  kind: 'escape-analysis',
  name: 'SK-008 · Escape-rate analysis',
  tagline:
    'Two-arm correlated-failure model: what a cell-diff comparator cannot catch — common-cause escapes and under-tolerance high-consequence errors',
  study: 'CDISCPILOT01 (Phase 2, cardiovascular)',
  source: 'synthetic',
  detail: `${CALIBRATION.cellsPerTrial.toLocaleString()} cells/package · ${CALIBRATION.trials} Monte-Carlo trials`,
}

// run() returns an initial computation at the calibrated defaults. The dashboard
// recomputes live as the controls move; this is just the first paint + the
// sweep/grid scaffolding.
export function run({ params } = {}) {
  const p = { ...CALIBRATION, ...params }
  const result = runEscapeModel(p)
  const sweep = rhoSweep(p)
  return {
    meta: { ...meta, totalUnits: p.cellsPerTrial },
    params: p,
    result,
    sweep,
  }
}

export { runEscapeModel, rhoSweep }
