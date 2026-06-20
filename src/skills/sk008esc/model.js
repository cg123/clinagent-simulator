// model.js — SK-008 escape-rate model.
//
// A two-arm correlated-failure model of TLF quality control.
//
// The premise. SK-008 ("RTF Quality Control") compares a PRODUCTION TLF package
// against an independently-produced QC reference, cell by cell. It flags a cell
// iff the two values DISAGREE under its comparison rules. The race simulation in
// ../sk008 shows the obvious win: against a fixed set of planted *divergences*,
// an exact differ has 100% recall. But that framing hides the failure mode that
// actually decides whether a cell-diff comparator is fit for submission-grade
// QC:
//
//   A COMMON-CAUSE ESCAPE — both the production arm and the QC arm independently
//   arrive at the SAME WRONG VALUE. The differ sees agreement and passes the
//   cell. The error ships. No divergence-based comparator can detect this,
//   structurally, no matter how exhaustive or fast it is.
//
// This model decomposes each cell's per-arm error into an independent ("own
// slip") component and a SHARED common-cause component governed by a correlation
// parameter rho (spec ambiguity, shared SAP, shared macros/tooling). rho is the
// parameter that matters most and the one nobody measures. The two headline
// outputs are:
//
//   • escapeRate                — P(both arms produce the same wrong value)
//   • underTolHighConsequence   — fraction of high-consequence numeric errors
//                                 whose |Δ| falls under the comparator's
//                                 tolerance (its designed-in blind region)
//
// plus the familiar sensitivity / specificity. These are the numbers that tell
// you whether tolerance-based cell comparison is even the right paradigm for
// inference-bearing cells.
//
// Everything here is a pure function of (params, {trials, seed}); given the same
// inputs it returns the same numbers, so the dashboard is reproducible.

// deterministic PRNG (same mulberry32 used across the simulator)
function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// --- calibration anchors --------------------------------------------------
//
// Order-of-magnitude only, and deliberately documented so the assumptions are
// auditable rather than buried. TLF cells are DERIVED AGGREGATES, not
// transcribed fields, so raw data-entry rates understate the consequential-error
// tail; we anchor the per-cell rate above the data-entry numbers.
//
//   • Double-data-entry: ~14 errors / 10,000 fields overall; the vital/important
//     subset ~2.5 / 10,000.
//   • SCDM acceptable-quality envelope: 50 / 10,000 overall; 0–10 / 10,000 for
//     critical variables.
//   • ~14% of errors land in analysis-critical fields.
//   • Human reliability analysis (HEART / THERP / SPAR-H): nominal human error
//     probability to transcribe/check a numeric value ~1e-3 to 1e-2, with
//     error-producing-condition multipliers (time pressure, unfamiliar format,
//     ambiguous instruction). This is the literature that yields a *model of
//     human failure with quantified probabilities*, not just outcome rates.
//   • Sacks (JAMA): efficacy-endpoint inconsistencies — not safety — are what
//     disproportionately separate never-approved from eventually-approved
//     applications. Hence the criticality loss weights below.
export const CALIBRATION = {
  // per-arm per-cell probability of a consequential error, at the default EPCs.
  // 60 / 10,000 ≈ above SCDM overall, reflecting that aggregates amplify the
  // data-entry tail. The slider scales this.
  basePerArmRate: 0.006,
  // HRA error-producing-condition multiplier applied to the human/production arm
  // under the default scenario (modest time pressure + format familiarity).
  epcMultiplier: 1.0,
  // correlation between the two arms' error processes (shared spec/tooling).
  rho: 0.3,
  // numeric comparison tolerance (absolute, in "last reported place" units after
  // scaling per category). SK-008's step function lives here.
  tolerance: 0.05,
  // share of the package that is the cosmetic / formatting-only NEGATIVE class
  // (used to measure specificity — over-flagging cosmetics is the real-world
  // failure mode of these comparators).
  cosmeticShare: 0.18,
  // cells per simulated package and number of Monte-Carlo trials.
  cellsPerTrial: 1240, // ≈ the SK-008 race package size
  trials: 200,
}

// --- criticality -> regulatory loss weight --------------------------------
// Primary efficacy dominates (Sacks); safety next; supportive least. Cosmetic
// carries no consequence weight (its only role is the specificity denominator).
export const CRITICALITY = {
  primaryEfficacy: { label: 'Primary efficacy', weight: 10, high: true },
  safety: { label: 'Safety', weight: 4, high: true },
  supportive: { label: 'Supportive', weight: 1, high: false },
  cosmetic: { label: 'Cosmetic', weight: 0, high: false },
}

// mixture weights for which criticality a (non-cosmetic) cell carries.
// ~14% analysis-critical is split across primary-efficacy + safety.
const CRITICALITY_MIX = [
  ['primaryEfficacy', 0.05],
  ['safety', 0.12],
  ['supportive', 0.83],
]

// --- error-type taxonomy ---------------------------------------------------
// Each category knows whether it is numeric (subject to the tolerance step
// function) or text (subject to whitespace-normalized string equality), how
// likely it is to be common-cause (rhoBias scales the shared component — wrong
// denominator / population are systematic and shared by construction), and a
// category-conditional magnitude model that returns |Δ| in tolerance units.
//
// The magnitude models are where TLF QC differs sharply from cell-level data
// entry: the dangerous errors are the ones that land *under* tolerance.
export const CATEGORIES = [
  {
    key: 'transposition',
    label: 'Numeric transposition / typo',
    numeric: true,
    rhoBias: 0.7, // a digit swap is mostly an own-slip
    weight: 0.2,
    // digit swaps span small to large; many land near or below tolerance
    delta: (r) => (r < 0.55 ? r * 0.09 : 0.1 + r * 4),
  },
  {
    key: 'ulp',
    label: 'Rounding / ±1 last place (ULP)',
    numeric: true,
    rhoBias: 1.1, // shared rounding convention → highly common-cause
    weight: 0.18,
    // THE dangerous one: ±1 in the last place hides under any sane tolerance
    delta: (r) => 0.005 + r * 0.06,
  },
  {
    key: 'decimalShift',
    label: 'Decimal-shift (×10 / ÷10)',
    numeric: true,
    rhoBias: 0.6,
    weight: 0.08,
    // an order-of-magnitude slip is large and reliably caught
    delta: (r) => 3 + r * 20,
  },
  {
    key: 'wrongDenominator',
    label: 'Wrong denominator',
    numeric: true,
    rhoBias: 1.6, // systematic, shared SAP interpretation → strongly common-cause
    weight: 0.12,
    delta: (r) => 0.3 + r * 6, // percentage point shifts, usually caught
  },
  {
    key: 'wrongPopulation',
    label: 'Wrong analysis population (ITT/Safety/PP)',
    numeric: true,
    rhoBias: 1.8, // both arms read the same ambiguous population spec
    weight: 0.07,
    delta: (r) => 0.2 + r * 5,
  },
  {
    key: 'columnSwap',
    label: 'Treatment-group / column swap',
    numeric: true,
    rhoBias: 0.9,
    weight: 0.06,
    delta: (r) => 0.5 + r * 8, // affects the comparison directly; mostly visible
  },
  {
    key: 'copyPaste',
    label: 'Wrong source / copy-paste from adjacent table',
    numeric: true,
    rhoBias: 1.3, // shared upstream dataset → correlated within a table
    weight: 0.07,
    delta: (r) => (r < 0.4 ? r * 0.1 : 0.2 + r * 7),
  },
  {
    key: 'sortOrder',
    label: 'Sort / order error in listing',
    numeric: true,
    rhoBias: 0.8,
    weight: 0.04,
    delta: (r) => (r < 0.5 ? r * 0.08 : 0.2 + r * 3),
  },
  {
    key: 'signUnit',
    label: 'Sign / unit error',
    numeric: true,
    rhoBias: 0.9,
    weight: 0.04,
    delta: (r) => 1 + r * 15, // usually large
  },
  {
    key: 'labelText',
    label: 'Title / footnote / population-label',
    numeric: false, // routed to string equality, not tolerance
    rhoBias: 1.2,
    weight: 0.07,
    delta: () => Infinity, // any text difference is "caught" if arms diverge
  },
]

const NUMERIC_CATEGORIES = CATEGORIES.filter((c) => c.numeric)

// pick from a [key, weight] mixture
function pickWeighted(rng, mix) {
  const total = mix.reduce((s, [, w]) => s + w, 0)
  let x = rng() * total
  for (const [key, w] of mix) {
    x -= w
    if (x <= 0) return key
  }
  return mix[mix.length - 1][0]
}

function pickCategory(rng) {
  return pickWeighted(rng, CATEGORIES.map((c) => [c.key, c.weight]))
}

const CAT_BY_KEY = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]))

// clamp rho*bias into [0,1] (a category can be more or less shared than the
// package-level rho, but it is still a probability).
function effectiveRho(rho, bias) {
  return Math.max(0, Math.min(1, rho * bias))
}

// Decide, for one cell, what each arm does. Returns one of:
//   'escape'     — both arms err to the SAME wrong value (common-cause)
//   'divergent'  — exactly one arm errs, or both err to different values
//   'clean'      — neither arm errs
// plus the |Δ| (tolerance units) of the wrong value when an error is present.
function simulateCell(rng, cat, pErr, rho) {
  const rEff = effectiveRho(rho, cat.rhoBias)
  const common = rng() < rEff
  if (common) {
    // shared cause is "armed": if it fires, BOTH arms take the same wrong value.
    if (rng() < pErr) {
      return { outcome: 'escape', delta: cat.delta(rng()) }
    }
    return { outcome: 'clean', delta: 0 }
  }
  // independent regime: each arm slips on its own.
  const prodErr = rng() < pErr
  const qcErr = rng() < pErr
  if (!prodErr && !qcErr) return { outcome: 'clean', delta: 0 }
  // if both independently err they land on different wrong values (accidental
  // same-value collision is negligible for continuous/aggregate cells) → the
  // arms diverge and the differ flags it. If exactly one errs, also divergent.
  // The reported Δ (for the joint distribution) is the production-side error.
  return { outcome: 'divergent', delta: cat.delta(rng()) }
}

// detection: does SK-008 flag this cell? It flags iff the two arms DISAGREE
// under its rules. 'escape' → arms agree (never flagged). 'divergent' → arms
// disagree; for numeric cells the differ only *reports* it if |Δ| exceeds the
// tolerance step (a sub-tolerance divergence is treated as a match); text cells
// flag on any difference.
function flagged(outcome, delta, numeric, tolerance) {
  if (outcome !== 'divergent') return false
  if (!numeric) return true
  return delta > tolerance
}

// the canonical worst case, always present: a primary-efficacy p-value moving
// 0.049 → 0.051. Δ = 0.002 passes any reasonable tolerance, yet it flips the
// inference. It is a single cell, reported separately.
export const PVALUE_FLIP = {
  label: 'Primary efficacy p-value 0.049 → 0.051',
  delta: 0.002,
  criticality: 'primaryEfficacy',
  category: 'ulp',
}

// --- heatmap binning -------------------------------------------------------
// consequence axis: cosmetic / supportive / safety / primaryEfficacy (rows)
// |Δ| axis: log-ish bins in tolerance-relative units (columns)
export const DELTA_BINS = [0.1, 0.25, 0.5, 1, 2, 5, Infinity] // multiples of tol
export const CONSEQUENCE_ROWS = ['cosmetic', 'supportive', 'safety', 'primaryEfficacy']

function deltaBin(deltaOverTol) {
  for (let i = 0; i < DELTA_BINS.length; i++) {
    if (deltaOverTol <= DELTA_BINS[i]) return i
  }
  return DELTA_BINS.length - 1
}

// --- the Monte-Carlo run ---------------------------------------------------
export function runEscapeModel(params = {}, opts = {}) {
  const p = { ...CALIBRATION, ...params }
  const trials = opts.trials || p.trials
  const cells = opts.cells || p.cellsPerTrial
  const rng = mulberry32(opts.seed ?? 12345)

  const pErr = Math.max(0, Math.min(1, p.basePerArmRate * p.epcMultiplier))
  const tol = p.tolerance
  const rho = p.rho

  // accumulators
  let trueErrors = 0 // cells where production is actually wrong (escape or divergent)
  let flaggedTrue = 0 // true errors the differ flagged
  let escapes = 0 // common-cause escapes (never flagged)
  let negatives = 0 // cosmetic cells (no real error)
  let falseFlags = 0 // cosmetic cells the differ flagged anyway
  let highConsequenceNumeric = 0
  let highConsequenceUnderTol = 0
  let weightedTrueErr = 0
  let weightedEscaped = 0

  // per-category tallies of escapes and under-tolerance misses
  const byCategory = {}
  for (const c of CATEGORIES) byCategory[c.key] = { label: c.label, escapes: 0, underTol: 0, errors: 0 }

  // joint (consequence × Δ) grid
  const joint = CONSEQUENCE_ROWS.map(() => DELTA_BINS.map(() => 0))

  for (let t = 0; t < trials; t++) {
    for (let i = 0; i < cells; i++) {
      // is this a cosmetic (negative-class) cell?
      const isCosmetic = rng() < p.cosmeticShare
      if (isCosmetic) {
        negatives++
        // formatting-only diffs: the arms can still differ cosmetically. A
        // well-behaved comparator normalizes whitespace/precision and does NOT
        // flag these. We model a small residual over-flag probability driven by
        // how aggressively text equality is applied (textStrictness in [0,1]).
        const strict = p.textStrictness ?? 0.0
        if (rng() < strict * 0.5) falseFlags++
        continue
      }

      const cat = CAT_BY_KEY[pickCategory(rng)]
      const criticality = pickWeighted(rng, CRITICALITY_MIX)
      const { outcome, delta } = simulateCell(rng, cat, pErr, rho)
      if (outcome === 'clean') continue

      // a real production error exists.
      trueErrors++
      byCategory[cat.key].errors++
      const w = CRITICALITY[criticality].weight
      weightedTrueErr += w

      const isFlagged = flagged(outcome, delta, cat.numeric, tol)
      if (isFlagged) flaggedTrue++

      if (outcome === 'escape') {
        escapes++
        weightedEscaped += w
        byCategory[cat.key].escapes++
      }

      // under-tolerance high-consequence accounting (numeric only)
      const high = CRITICALITY[criticality].high
      if (cat.numeric) {
        if (high) {
          highConsequenceNumeric++
          if (delta <= tol) highConsequenceUnderTol++
        }
        if (!isFlagged && delta <= tol && outcome === 'divergent') byCategory[cat.key].underTol++
      }

      // joint grid: row by consequence, col by Δ/tol bin (numeric cells only;
      // text cells have Δ = Infinity and live in the top bin)
      const row = CONSEQUENCE_ROWS.indexOf(criticality)
      const col = deltaBin(cat.numeric ? delta / tol : Infinity)
      if (row >= 0) joint[row][col]++
    }
  }

  const sensitivity = trueErrors ? flaggedTrue / trueErrors : 1
  const specificity = negatives ? (negatives - falseFlags) / negatives : 1
  const escapeRate = trueErrors ? escapes / trueErrors : 0
  const underTolHighConsequence = highConsequenceNumeric ? highConsequenceUnderTol / highConsequenceNumeric : 0
  const weightedEscapeRate = weightedTrueErr ? weightedEscaped / weightedTrueErr : 0

  return {
    params: { ...p, pErr },
    counts: { trials, cells, trueErrors, flaggedTrue, escapes, negatives, falseFlags },
    sensitivity,
    specificity,
    escapeRate,
    underTolHighConsequence,
    weightedEscapeRate,
    byCategory: CATEGORIES.map((c) => byCategory[c.key]).filter((c) => c.errors > 0 || c.escapes > 0),
    joint,
    pvalueFlip: {
      ...PVALUE_FLIP,
      // the flip cell escapes whenever its Δ is under tolerance — i.e. for any
      // tolerance ≥ 0.002 the differ cannot catch it.
      escapesUnderTolerance: PVALUE_FLIP.delta <= tol,
    },
  }
}

// escapeRate as a function of rho, holding everything else fixed. Used for the
// sensitivity-sweep chart. Returns [{ rho, escapeRate, weightedEscapeRate }].
export function rhoSweep(params = {}, opts = {}) {
  const steps = opts.steps || 21
  const out = []
  for (let i = 0; i < steps; i++) {
    const rho = i / (steps - 1)
    // fewer trials per point keeps the sweep snappy; seed varies by step so
    // points are independent yet reproducible.
    const r = runEscapeModel({ ...params, rho }, { trials: opts.trials || 60, seed: 9000 + i })
    out.push({ rho, escapeRate: r.escapeRate, weightedEscapeRate: r.weightedEscapeRate })
  }
  return out
}
