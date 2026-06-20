import React, { useMemo, useState } from 'react'
import {
  runEscapeModel,
  rhoSweep,
  CALIBRATION,
  CATEGORIES,
  DELTA_BINS,
  CONSEQUENCE_ROWS,
  CRITICALITY,
} from '../skills/sk008esc/model.js'

// preset category-mix scenarios (scale the base rate; the taxonomy weights are
// fixed in the model). Kept simple — a single rate multiplier per scenario.
const SCENARIOS = [
  { key: 'typical', label: 'Typical submission', rateMul: 1.0, epc: 1.0 },
  { key: 'pressure', label: 'Time pressure (HRA EPC↑)', rateMul: 1.0, epc: 2.5 },
  { key: 'clean', label: 'Mature, low-error', rateMul: 0.4, epc: 1.0 },
]

const pct = (x) => `${(x * 100).toFixed(1)}%`

function MetricCard({ label, value, sub, tone }) {
  return (
    <div className={`esc-card ${tone || ''}`}>
      <div className="esc-card-val">{value}</div>
      <div className="esc-card-label">{label}</div>
      {sub && <div className="esc-card-sub">{sub}</div>}
    </div>
  )
}

// (consequence × Δ) heatmap. Columns are |Δ| in multiples of tolerance; the
// blind region (|Δ| ≤ tol, i.e. the first column band) is shaded — that is the
// comparator's designed-in blind spot, and the high-consequence cells that land
// there are the dangerous escapes.
function Heatmap({ joint }) {
  const W = 460
  const H = 200
  const padL = 96
  const padB = 30
  const cols = DELTA_BINS.length
  const rows = CONSEQUENCE_ROWS.length
  const cw = (W - padL) / cols
  const ch = (H - padB) / rows
  const max = Math.max(1, ...joint.flat())
  const colLabel = (i) =>
    i === 0 ? '≤0.1' : DELTA_BINS[i] === Infinity ? '>5×' : `≤${DELTA_BINS[i]}×`
  // the "blind band" = columns whose upper edge is within tolerance (≤ 1× tol)
  const blindCols = DELTA_BINS.filter((b) => b <= 1).length

  return (
    <svg className="esc-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="consequence by delta heatmap">
      {/* blind-region shade */}
      <rect x={padL} y={0} width={cw * blindCols} height={H - padB} className="esc-blind" />
      <text x={padL + 4} y={12} className="esc-blind-label">under tolerance → never flagged</text>
      {CONSEQUENCE_ROWS.map((rk, r) =>
        joint[r].map((v, c) => {
          const hi = CRITICALITY[rk].high
          const intensity = v / max
          return (
            <rect
              key={`${r}-${c}`}
              x={padL + c * cw}
              y={r * ch}
              width={cw - 1}
              height={ch - 1}
              fill={hi ? '#ff6b6b' : '#5b8def'}
              opacity={0.12 + intensity * 0.85}
            >
              <title>
                {CRITICALITY[rk].label} · {colLabel(c)} tol · {v}
              </title>
            </rect>
          )
        })
      )}
      {/* row labels */}
      {CONSEQUENCE_ROWS.map((rk, r) => (
        <text key={rk} x={padL - 6} y={r * ch + ch / 2 + 3} textAnchor="end" className="esc-axis">
          {CRITICALITY[rk].label}
        </text>
      ))}
      {/* col labels */}
      {DELTA_BINS.map((_, c) => (
        <text key={c} x={padL + c * cw + cw / 2} y={H - padB + 16} textAnchor="middle" className="esc-axis">
          {colLabel(c)}
        </text>
      ))}
      <text x={padL + (W - padL) / 2} y={H - 2} textAnchor="middle" className="esc-axis-title">
        |Δ| relative to tolerance →
      </text>
    </svg>
  )
}

// escape-rate vs ρ. The current ρ is marked. Shows how fast SK-008 degrades as
// common-cause coupling rises.
function Sweep({ sweep, rho }) {
  const W = 460
  const H = 200
  const padL = 44
  const padB = 28
  const padT = 12
  const x = (r) => padL + r * (W - padL - 8)
  const maxY = Math.max(0.001, ...sweep.map((s) => s.escapeRate))
  const y = (v) => padT + (1 - v / maxY) * (H - padB - padT)
  const pts = sweep.map((s) => `${x(s.rho).toFixed(1)},${y(s.escapeRate).toFixed(1)}`).join(' ')
  const cur = sweep.reduce((a, b) => (Math.abs(b.rho - rho) < Math.abs(a.rho - rho) ? b : a), sweep[0])

  return (
    <svg className="esc-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="escape rate versus rho">
      {/* axes */}
      <line x1={padL} y1={padT} x2={padL} y2={H - padB} className="esc-axis-line" />
      <line x1={padL} y1={H - padB} x2={W - 8} y2={H - padB} className="esc-axis-line" />
      {[0, 0.5, 1].map((g) => (
        <text key={g} x={padL - 6} y={y(g * maxY) + 3} textAnchor="end" className="esc-axis">
          {pct(g * maxY)}
        </text>
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((g) => (
        <text key={g} x={x(g)} y={H - padB + 14} textAnchor="middle" className="esc-axis">
          {g}
        </text>
      ))}
      <polyline points={pts} className="esc-line" />
      {/* current rho marker */}
      <line x1={x(cur.rho)} y1={padT} x2={x(cur.rho)} y2={H - padB} className="esc-marker" />
      <circle cx={x(cur.rho)} cy={y(cur.escapeRate)} r={4} className="esc-dot" />
      <text x={padL + (W - padL) / 2} y={H - 2} textAnchor="middle" className="esc-axis-title">
        ρ (arm-to-arm error correlation) →
      </text>
    </svg>
  )
}

function CategoryBars({ byCategory }) {
  const rows = [...byCategory].sort((a, b) => b.escapes - a.escapes)
  const max = Math.max(1, ...rows.map((r) => r.escapes + r.underTol))
  if (!rows.length) return <div className="esc-empty">No errors generated at these settings.</div>
  return (
    <div className="esc-bars">
      {rows.map((r) => (
        <div className="esc-bar-row" key={r.label}>
          <div className="esc-bar-label">{r.label}</div>
          <div className="esc-bar-track">
            <div className="esc-bar esc-bar-esc" style={{ width: `${(r.escapes / max) * 100}%` }} title={`${r.escapes} escapes`} />
            <div className="esc-bar esc-bar-ut" style={{ width: `${(r.underTol / max) * 100}%` }} title={`${r.underTol} under-tolerance misses`} />
          </div>
          <div className="esc-bar-num">{r.escapes + r.underTol}</div>
        </div>
      ))}
      <div className="esc-bar-legend">
        <span><i className="sw esc" /> common-cause escape</span>
        <span><i className="sw ut" /> under-tolerance miss</span>
      </div>
    </div>
  )
}

export default function EscapeAnalysis() {
  const [rho, setRho] = useState(CALIBRATION.rho)
  const [rate, setRate] = useState(CALIBRATION.basePerArmRate)
  const [tol, setTol] = useState(CALIBRATION.tolerance)
  const [scenario, setScenario] = useState('typical')
  const [trials, setTrials] = useState(CALIBRATION.trials)

  const sc = SCENARIOS.find((s) => s.key === scenario)
  const params = useMemo(
    () => ({
      rho,
      basePerArmRate: rate * sc.rateMul,
      epcMultiplier: sc.epc,
      tolerance: tol,
    }),
    [rho, rate, tol, sc]
  )

  const result = useMemo(() => runEscapeModel(params, { trials, seed: 42 }), [params, trials])
  const sweep = useMemo(() => rhoSweep(params, { steps: 21, trials: 60 }), [params])

  return (
    <main className="escape">
      <section className="esc-controls">
        <label className="esc-ctl esc-ctl-wide">
          <span>
            ρ — arm correlation <b>{rho.toFixed(2)}</b>
          </span>
          <input type="range" min="0" max="1" step="0.01" value={rho} onChange={(e) => setRho(+e.target.value)} />
          <em>spec ambiguity + shared SAP/macros</em>
        </label>
        <label className="esc-ctl">
          <span>
            base per-arm rate <b>{(rate * sc.rateMul * 10000).toFixed(0)}/10⁴</b>
          </span>
          <input type="range" min="0.0005" max="0.03" step="0.0005" value={rate} onChange={(e) => setRate(+e.target.value)} />
        </label>
        <label className="esc-ctl">
          <span>
            numeric tolerance <b>±{tol}</b>
          </span>
          <input type="range" min="0.001" max="1" step="0.001" value={tol} onChange={(e) => setTol(+e.target.value)} />
        </label>
        <label className="esc-ctl">
          <span>scenario (HRA EPC)</span>
          <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {SCENARIOS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="esc-ctl">
          <span>
            trials <b>{trials}</b>
          </span>
          <input type="range" min="50" max="500" step="50" value={trials} onChange={(e) => setTrials(+e.target.value)} />
        </label>
      </section>

      <section className="esc-cards">
        <MetricCard label="Common-cause escape rate" value={pct(result.escapeRate)} tone="danger" sub="both arms, same wrong value — a differ cannot see this" />
        <MetricCard label="Under-tolerance high-consequence" value={pct(result.underTolHighConsequence)} tone="danger" sub="critical numeric errors with |Δ| ≤ tolerance" />
        <MetricCard label="Sensitivity" value={pct(result.sensitivity)} sub="of real errors, the fraction flagged" />
        <MetricCard label="Specificity" value={pct(result.specificity)} sub="cosmetic diffs correctly not flagged" />
      </section>

      <section className="esc-grid2">
        <div className="esc-panel">
          <h3>Consequence × Δ — the comparator's blind region</h3>
          <Heatmap joint={result.joint} />
          <p className="esc-note">
            Red rows are high-consequence (efficacy/safety). Cells in the shaded band have |Δ| within tolerance, so an exact
            differ treats them as a match. High-consequence mass in that band is shipped error.
          </p>
        </div>
        <div className="esc-panel">
          <h3>Escape rate vs ρ</h3>
          <Sweep sweep={sweep} rho={rho} />
          <p className="esc-note">
            At ρ = 0 (truly independent QC) escapes vanish — the race's premise. As shared spec interpretation and tooling
            couple the arms, the escape rate climbs and exhaustive cell-diffing stops helping.
          </p>
        </div>
      </section>

      <section className="esc-grid2">
        <div className="esc-panel">
          <h3>Where the escapes come from</h3>
          <CategoryBars byCategory={result.byCategory} />
        </div>
        <div className="esc-panel esc-callout">
          <h3>The case tolerance cannot survive</h3>
          <div className="esc-pflip">
            <div className="esc-pflip-val">0.049 → 0.051</div>
            <div className="esc-pflip-txt">
              A primary-efficacy p-value. Δ = 0.002 passes any tolerance ≥ 0.002 — yet it flips the trial's conclusion.
              {result.pvalueFlip.escapesUnderTolerance ? (
                <strong className="bad"> At ±{tol} this slips through.</strong>
              ) : (
                <strong className="ok"> At ±{tol} this would be flagged.</strong>
              )}
            </div>
          </div>
          <p className="esc-note">
            Tolerance-based comparison is the wrong paradigm for inference-bearing cells: the numeric distance is tiny but the
            regulatory consequence is total. This is why escapes must be weighted by criticality, not counted equally.
            <br />
            <span className="esc-weighted">
              Criticality-weighted escape rate: <b>{pct(result.weightedEscapeRate)}</b>
            </span>
          </p>
        </div>
      </section>

      <footer className="esc-footer">
        Two-arm correlated-failure model · per-cell error decomposed into independent + Bernoulli(ρ) common-cause components.
        Rates are order-of-magnitude calibrated from data-quality literature (double-data-entry ≈14/10⁴, SCDM envelope,
        ~14% analysis-critical) and human-reliability analysis (HEART/THERP/SPAR-H nominal HEPs + EPC multipliers); criticality
        weights follow the Sacks (JAMA) finding that efficacy inconsistencies dominate approval outcomes. Illustrative, not a
        validated instrument.
      </footer>
    </main>
  )
}
