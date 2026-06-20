// humanReviewer.js
//
// A deliberately *fair* model of a skilled human reviewer doing SK-005 by hand.
// It is not a strawman: the human reliably catches hard ERRORs and most
// WARNINGs. Where humans lose is the documented failure mode of manual log QC —
// the dangerous NOTE buried deep in the log, surrounded by hundreds of harmless
// NOTEs. Two effects drive misses, both empirically real:
//
//   1. Fatigue  — attention degrades the further down a long log you scroll.
//   2. Noise    — a dangerous NOTE hidden among many benign NOTEs is easy to
//                 read straight past.
//
// The human also reads at human speed (~2 lines/sec, carefully) and
// occasionally over-flags a benign NOTE (a false positive). Everything is
// seeded, so the run is reproducible and the scoreboard is exact.

import { SEVERITY, isBenignNote } from './issueRules.js'

const LINES_PER_SEC = 2.2 // careful manual reading

function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// local density of benign NOTEs around a given line (the "haystack")
function noiseAround(lines, idx, window = 12) {
  let benign = 0
  const lo = Math.max(0, idx - window)
  const hi = Math.min(lines.length - 1, idx + window)
  for (let i = lo; i <= hi; i++) if (isBenignNote(lines[i].text)) benign++
  return benign / (hi - lo + 1) // 0..1
}

function catchProbability(issue, posFrac, noise) {
  if (issue.severity === SEVERITY.ERROR) return 0.98 // hard to miss; SAS shouts
  if (issue.severity === SEVERITY.WARNING) return 0.88
  // dangerous NOTE: this is where manual review genuinely gets hard — a clean
  // log has hundreds of benign NOTEs and the dangerous one reads just like them.
  // A skilled reviewer catches most, but fatigue + noise still take a toll.
  const base = 0.74
  const fatigue = 0.2 * posFrac // up to -0.20 deep in the log
  const haystack = 0.12 * noise // up to -0.12 in dense noise
  return Math.max(0.2, base - fatigue - haystack)
}

export function runHuman({ lines, groundTruth }, seed = 7) {
  const rng = mulberry32(seed)
  const total = lines.length
  const lineIndexByNo = new Map(lines.map((l, i) => [l.n, i]))

  const findings = []
  const missed = []

  for (const issue of groundTruth) {
    const idx = lineIndexByNo.get(issue.lineNo)
    const posFrac = issue.lineNo / total
    const noise = noiseAround(lines, idx)
    const pCatch = catchProbability(issue, posFrac, noise)
    const caught = rng() < pCatch
    const t = issue.lineNo / LINES_PER_SEC + rng() * 2

    if (caught) {
      findings.push({ ...issue, t, flaggedBy: 'human' })
    } else {
      missed.push({ ...issue, reason: posFrac > 0.6 ? 'fatigue (deep in log)' : noise > 0.5 ? 'buried in benign NOTEs' : 'scanned past' })
    }
  }

  // occasional over-flagging: a benign NOTE that "looked off"
  const falsePositives = []
  for (let i = 0; i < lines.length && falsePositives.length < 4; i++) {
    if (isBenignNote(lines[i].text) && rng() < 0.004) {
      falsePositives.push({
        lineNo: lines[i].n,
        t: lines[i].n / LINES_PER_SEC + rng() * 2,
        snippet: lines[i].text.trim(),
        note: 'Benign NOTE flagged for follow-up (not actionable).',
        flaggedBy: 'human',
      })
    }
  }

  const elapsedSec = total / LINES_PER_SEC + groundTruth.length * 3 // + time spent writing up findings

  return {
    reviewer: 'human',
    findings,
    missed,
    falsePositives,
    elapsedSec,
    linesScanned: total,
  }
}
