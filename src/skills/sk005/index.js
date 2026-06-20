// SK-005 · SAS Log Review — normalized skill module (wraps the original engine).

import { generateSyntheticLog } from '../../engine/syntheticLog.js'
import { runClinAgent } from '../../engine/clinAgentReviewer.js'
import { runHuman } from '../../engine/humanReviewer.js'
import { scoreReviewer, verdict } from '../../engine/scoring.js'
import { buildAudit } from '../../engine/audit.js'

const HUMAN_LINES_PER_SEC = 2.2

export const meta = {
  id: 'sk005',
  name: 'SK-005 · SAS Log Review',
  tagline: 'Catch every actionable message in a SAS batch log before certifying a clean log',
  humanTitle: 'Human Reviewer',
  humanSub: 'Senior statistical programmer · manual log scan',
  agentTitle: 'ClinAgent',
  agentSub: 'SK-005 rule engine · reads every line, never fatigues',
  unitNoun: 'lines',
  scanVerb: 'scanning log',
  criticalSeverities: ['ERROR', 'NOTE'],
  humanUnitsPerSec: HUMAN_LINES_PER_SEC,
  defaultSpeed: 50,
}

const withId = (f) => ({ ...f, id: `L${f.lineNo}`, locator: `Line ${f.lineNo}` })

export function run({ humanSeed } = {}) {
  const data = generateSyntheticLog()
  const groundTruth = data.groundTruth.map(withId)
  const agentRaw = runClinAgent(data)
  const humanRaw = runHuman(data, humanSeed)

  const agentResult = {
    reviewer: 'clinagent',
    findings: agentRaw.findings.map(withId),
    missed: [],
    falsePositives: [],
    elapsedSec: agentRaw.elapsedSec,
    unitsScanned: data.lines.length,
  }
  const humanResult = {
    reviewer: 'human',
    findings: humanRaw.findings.map(withId),
    missed: humanRaw.missed.map(withId),
    falsePositives: humanRaw.falsePositives.map(withId),
    elapsedSec: humanRaw.elapsedSec,
    unitsScanned: data.lines.length,
  }

  const humanScore = scoreReviewer(humanResult, groundTruth, meta.criticalSeverities)
  const agentScore = scoreReviewer(agentResult, groundTruth, meta.criticalSeverities)

  return {
    meta: {
      ...meta,
      study: data.meta.study,
      source: data.meta.source,
      totalUnits: data.lines.length,
      detail: `${data.meta.programs.length} programs · ${data.meta.totalLines.toLocaleString()} log lines · ${groundTruth.length} planted issues`,
    },
    human: { result: humanResult, score: humanScore },
    agent: { result: agentResult, score: agentScore },
    verdict: verdict(humanScore, agentScore),
    groundTruth,
    artifact: { kind: 'log', lines: data.lines },
    audit: buildAudit(groundTruth, humanResult, agentResult),
  }
}
