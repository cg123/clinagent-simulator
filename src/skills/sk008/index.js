// SK-008 · RTF Quality Control — normalized skill module.

import { generateTLF } from './generateTLF.js'
import { runHumanQC, runClinAgentQC, HUMAN_CELLS_PER_SEC } from './reviewers.js'
import { scoreReviewer, verdict } from '../../engine/scoring.js'
import { buildAudit } from '../../engine/audit.js'

export const meta = {
  id: 'sk008',
  name: 'SK-008 · RTF Quality Control',
  tagline: 'Independent QC of production TLF outputs against the validated reference',
  humanTitle: 'Human QC Programmer',
  humanSub: 'Senior programmer · independent cell-by-cell verification',
  agentTitle: 'ClinAgent',
  agentSub: 'SK-008 RTF differ · exact cell + metadata comparison, exhaustive',
  unitNoun: 'cells',
  scanVerb: 'comparing cells',
  criticalSeverities: ['CRITICAL'],
  humanUnitsPerSec: HUMAN_CELLS_PER_SEC,
  defaultSpeed: 180,
}

export function run({ humanSeed } = {}) {
  const data = generateTLF()
  const humanResult = runHumanQC(data, humanSeed)
  const agentResult = runClinAgentQC(data)
  const humanScore = scoreReviewer(humanResult, data.groundTruth, meta.criticalSeverities)
  const agentScore = scoreReviewer(agentResult, data.groundTruth, meta.criticalSeverities)

  return {
    meta: {
      ...meta,
      study: data.meta.study,
      source: data.meta.source,
      totalUnits: data.totalCells,
      detail: `${data.meta.tableCount} tables · ${data.totalCells.toLocaleString()} reported cells · ${data.meta.plantedDiscrepancies} planted discrepancies`,
    },
    human: { result: humanResult, score: humanScore },
    agent: { result: agentResult, score: agentScore },
    verdict: verdict(humanScore, agentScore),
    groundTruth: data.groundTruth,
    artifact: { kind: 'tlf', tables: data.tables },
    audit: buildAudit(data.groundTruth, humanResult, agentResult),
  }
}
