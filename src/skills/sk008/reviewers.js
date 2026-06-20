// reviewers.js — SK-008 RTF QC reviewers.
//
// The human here is a STRONG professional, not a strawman: a senior QC
// programmer doing independent cell-by-cell verification. They catch the large
// majority of discrepancies, including most CRITICAL ones, and rarely raise a
// false alarm. Where they lose is not competence — it's the two things no human
// beats at scale:
//
//   • Volume   — a dozen tables and ~1,240 reported cells take ~30 minutes of
//                careful comparison.
//   • Subtlety — a sub-threshold rounding, a digit-transposed count buried deep
//                in a 120-row AE table, a p-value that quietly crosses 0.05.
//
// ClinAgent diffs every production cell and metadata field against the
// reference exactly: 100% recall, no false flags, in under a second.

const HUMAN_CELLS_PER_SEC = 0.45 // careful manual cell-by-cell QC, incl. cross-referencing source
const AGENT_CELLS_PER_SEC = 2500

function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Catch probability for a genuinely skilled reviewer. A senior QC programmer
// catches the overwhelming majority of discrepancies — and nearly every
// CRITICAL one. Their realistic losses are the subtle items (a sub-threshold
// rounding, a digit-transposed count deep in a long table) and, occasionally,
// a subtle critical like a p-value quietly crossing 0.05.
function catchProbability(d, numTables) {
  const base = d.severity === 'CRITICAL' ? 0.96 : d.severity === 'MAJOR' ? 0.88 : 0.7
  let p = base
  if (d.subtle) p *= 0.86 // subtle discrepancies are the hard ones, but a pro still usually gets them
  if (d.bigTable) p -= 0.04 // long listings hide cells
  p -= 0.03 * (d.tableIdx / Math.max(1, numTables - 1)) // mild end-of-package fatigue
  return Math.max(0.2, p)
}

export function runHumanQC({ groundTruth, totalCells, tables }, seed = 7) {
  const rng = mulberry32(seed)
  const numTables = tables.length
  const elapsedSec = totalCells / HUMAN_CELLS_PER_SEC + groundTruth.length * 5

  const findings = []
  const missed = []
  for (const d of groundTruth) {
    const p = catchProbability(d, numTables)
    // reveal time tracks table order through the package
    const t = ((d.tableIdx + 0.5) / numTables) * elapsedSec + rng() * 8
    if (rng() < p) {
      findings.push({ ...d, t })
    } else {
      missed.push({
        ...d,
        reason: d.subtle
          ? d.bigTable
            ? 'subtle value buried in a long listing'
            : 'sub-threshold rounding / near-invisible diff'
          : d.bigTable
          ? 'deep in a 120-row table'
          : 'scanned past under volume',
      })
    }
  }

  // a strong reviewer rarely over-flags; allow at most one borderline false alarm
  const falsePositives = []
  if (rng() < 0.35) {
    falsePositives.push({
      id: 'fp1',
      locator: 'T14.1.1 · Mean weight, kg (SD) · Total',
      snippet: 'production:  82.1 (14.2)        QC reference:  82.1 (14.2)',
      note: 'Queried as a possible rounding diff — confirmed matching on review (false alarm).',
      t: elapsedSec * 0.4,
    })
  }

  return {
    reviewer: 'human',
    findings,
    missed,
    falsePositives,
    elapsedSec,
    unitsScanned: totalCells,
  }
}

export function runClinAgentQC({ groundTruth, totalCells }) {
  const dt = 1 / AGENT_CELLS_PER_SEC
  const findings = groundTruth.map((d, i) => ({ ...d, t: (i + 1) * dt }))
  return {
    reviewer: 'clinagent',
    findings,
    missed: [],
    falsePositives: [],
    elapsedSec: totalCells / AGENT_CELLS_PER_SEC,
    unitsScanned: totalCells,
  }
}

export { HUMAN_CELLS_PER_SEC }
