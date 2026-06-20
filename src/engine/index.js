// index.js — public entry point for the simulation engine.
//
// runSimulation() loads a data source, runs both reviewers over the SAME log,
// scores each against ground truth, and returns everything the UI needs to
// play back the side-by-side race.

import { loadDataSource } from './dataSource.js'
import { runClinAgent } from './clinAgentReviewer.js'
import { runHuman } from './humanReviewer.js'
import { scoreReviewer, verdict } from './scoring.js'

export function runSimulation({ sourceId = 'synthetic', seed, humanSeed } = {}) {
  const data = loadDataSource(sourceId, { seed })

  const agentResult = runClinAgent(data)
  const humanResult = runHuman(data, humanSeed)

  const agentScore = scoreReviewer(agentResult, data.groundTruth)
  const humanScore = scoreReviewer(humanResult, data.groundTruth)

  return {
    data,
    agent: { result: agentResult, score: agentScore },
    human: { result: humanResult, score: humanScore },
    verdict: verdict(humanScore, agentScore),
  }
}

export { loadDataSource } from './dataSource.js'
export { formatDuration } from './scoring.js'
export { SEVERITY } from './issueRules.js'
