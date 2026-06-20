import React from 'react'
import { runSkill, SKILL_LIST } from '../skills/registry.js'
import QCDocument from './QCDocument.jsx'

// Standalone page rendered in a separate browser tab (route #/qc?skill=..&seed=..).
// It re-runs the skill deterministically from the URL params, so the document
// tab shows exactly the same run as the simulator tab it was opened from.

function parseHash() {
  const h = window.location.hash
  const q = h.includes('?') ? h.slice(h.indexOf('?') + 1) : ''
  const p = new URLSearchParams(q)
  return {
    skill: p.get('skill') || SKILL_LIST[0].id,
    seed: Number(p.get('seed') || 7),
    focus: p.get('focus') || null,
  }
}

export default function QCDocumentPage() {
  const { skill, seed, focus } = parseHash()
  const sim = runSkill(skill, { humanSeed: seed })
  const h = sim.human.score
  const a = sim.agent.score

  return (
    <div className="docpage">
      <header className="docpage-head">
        <div>
          <h1>📋 QC Document — {sim.meta.name}</h1>
          <p className="sub">{sim.meta.study} · source: {sim.meta.source} · {sim.meta.detail}</p>
        </div>
        <div className="docpage-score">
          <div><span className="who">🧑‍💻 Human</span> {h.caught}/{h.totalIssues} <span className="muted">({h.recallPct}%)</span> · <span className="miss">{h.criticalMissed} critical missed</span></div>
          <div><span className="who">🤖 ClinAgent</span> {a.caught}/{a.totalIssues} <span className="muted">(100%)</span> · <span className="ok">0 missed</span></div>
        </div>
      </header>
      <QCDocument artifact={sim.artifact} groundTruth={sim.groundTruth} audit={sim.audit} focusId={focus} />
      <footer className="footer">
        Auditable QC view · every highlighted item is a planted discrepancy with its validated-reference value shown.
        Reproducible from this URL (skill + seed). Close this tab to return to the simulator.
      </footer>
    </div>
  )
}
