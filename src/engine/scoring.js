// scoring.js
//
// Skill-agnostic scoring. A reviewer's findings are matched to the planted
// ground truth by stable id. Headline numbers a clinical-programming lead
// cares about: recall, false flags, CRITICAL issues missed (the regulatory
// risk), precision, and time.

export function scoreReviewer(result, groundTruth, criticalSeverities = []) {
  const crit = new Set(criticalSeverities)
  const foundIds = new Set(result.findings.map((f) => f.id))
  const truePositives = groundTruth.filter((g) => foundIds.has(g.id))
  const missed = groundTruth.filter((g) => !foundIds.has(g.id))
  const falsePositives = result.falsePositives || []

  const criticalTotal = groundTruth.filter((g) => crit.has(g.severity)).length
  const criticalMissed = missed.filter((g) => crit.has(g.severity)).length

  const recall = groundTruth.length ? truePositives.length / groundTruth.length : 1
  const precision =
    truePositives.length + falsePositives.length === 0
      ? 1
      : truePositives.length / (truePositives.length + falsePositives.length)

  return {
    reviewer: result.reviewer,
    totalIssues: groundTruth.length,
    caught: truePositives.length,
    missed: missed.length,
    missedList: missed,
    falsePositives: falsePositives.length,
    criticalTotal,
    criticalMissed,
    recallPct: Math.round(recall * 1000) / 10,
    precisionPct: Math.round(precision * 1000) / 10,
    elapsedSec: Math.round(result.elapsedSec),
    elapsedSecRaw: result.elapsedSec,
  }
}

export function formatDuration(sec) {
  if (sec < 1) return `${(sec * 1000).toFixed(0)} ms`
  if (sec < 60) return `${sec.toFixed(sec < 10 ? 1 : 0)} s`
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return `${m}m ${s.toString().padStart(2, '0')}s`
}

export function verdict(human, agent) {
  const speedup = human.elapsedSecRaw / Math.max(agent.elapsedSecRaw, 0.001)
  return {
    speedup: Math.round(speedup),
    criticalCaughtByAgentMissedByHuman: human.criticalMissed - agent.criticalMissed,
    agentClean: agent.missed === 0 && agent.falsePositives === 0,
  }
}
