import React, { useEffect, useMemo, useRef, useState } from 'react'
import { SKILL_LIST, DEFAULT_SKILL, runSkill } from './skills/registry.js'
import { formatDuration } from './engine/scoring.js'
import ReviewerPanel from './components/ReviewerPanel.jsx'
import Scoreboard from './components/Scoreboard.jsx'
import QCDocument from './components/QCDocument.jsx'
import EscapeAnalysis from './components/EscapeAnalysis.jsx'

const AGENT_COMPRESS = 0.1 // agent streams its findings across first 10% of the race (display only)

export default function App() {
  const [skillId, setSkillId] = useState(DEFAULT_SKILL)
  const [humanSeed, setHumanSeed] = useState(7)
  const [speed, setSpeed] = useState(SKILL_LIST.find((s) => s.id === DEFAULT_SKILL).defaultSpeed)
  const [vclock, setVclock] = useState(0)
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState(false)
  const [view, setView] = useState('race') // 'race' | 'doc'
  const [focusId, setFocusId] = useState(null)
  const raf = useRef(0)
  const startRef = useRef(0)

  const sim = useMemo(() => runSkill(skillId, { humanSeed }), [skillId, humanSeed])
  const meta = sim.meta
  const isEscape = meta.kind === 'escape-analysis'

  const totalUnits = meta.totalUnits
  const humanElapsed = isEscape ? 0 : sim.human.result.elapsedSec
  const agentWindow = humanElapsed * AGENT_COMPRESS
  const agentFindings = isEscape ? [] : sim.agent.result.findings
  const N = agentFindings.length

  // ---- animation loop -----------------------------------------------------
  useEffect(() => {
    if (!running) return
    startRef.current = performance.now() - (vclock / speed) * 1000
    const tick = (now) => {
      const vc = ((now - startRef.current) / 1000) * speed
      if (vc >= humanElapsed) {
        setVclock(humanElapsed)
        setRunning(false)
        setFinished(true)
        return
      }
      setVclock(vc)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, speed])

  const reset = (newSim = false) => {
    cancelAnimationFrame(raf.current)
    setRunning(false)
    setFinished(false)
    setVclock(0)
    if (newSim) setHumanSeed((s) => s + 1)
  }
  const start = () => {
    if (finished) reset()
    setRunning(true)
  }
  const skipToEnd = () => {
    cancelAnimationFrame(raf.current)
    setRunning(false)
    setVclock(humanElapsed)
    setFinished(true)
  }
  const changeSkill = (id) => {
    cancelAnimationFrame(raf.current)
    setRunning(false)
    setFinished(false)
    setVclock(0)
    setFocusId(null)
    setSkillId(id)
    const m = SKILL_LIST.find((s) => s.id === id)
    if (m) setSpeed(m.defaultSpeed)
  }

  const docUrl = (focus) =>
    `${window.location.pathname}${window.location.search}#/qc?skill=${skillId}&seed=${humanSeed}${focus ? `&focus=${focus}` : ''}`
  const openDocTab = (focus) => window.open(docUrl(focus), '_blank')
  const selectFinding = (id) => {
    setFocusId(id)
    setView('doc')
  }

  // ---- derive what each side has revealed at the current clock -------------
  const agentShown = finished ? agentFindings : agentFindings.filter((_, i) => vclock >= ((i + 1) / N) * agentWindow)
  const agentScanFrac = finished ? 1 : Math.min(1, vclock / agentWindow)
  const agentCurrentUnit = Math.min(totalUnits, Math.round(agentScanFrac * totalUnits))
  const agentDone = finished || vclock >= agentWindow

  const humanShown = isEscape ? [] : sim.human.result.findings.filter((f) => finished || vclock >= f.t)
  const humanFP = isEscape ? [] : sim.human.result.falsePositives.filter((f) => finished || vclock >= f.t)
  const humanScanFrac = finished ? 1 : Math.min(1, vclock / humanElapsed)
  const humanCurrentUnit = Math.min(totalUnits, Math.round(humanScanFrac * totalUnits))

  const elapsedLabel = formatDuration(Math.min(vclock, humanElapsed))

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <h1>ClinAgent · Human-vs-Agent Simulator</h1>
          <p className="tagline">
            {meta.tagline}
          </p>
        </div>
        <div className="study">
          <div><strong>Skill</strong> {meta.name}</div>
          <div><strong>Study</strong> {meta.study}</div>
          <div><strong>Source</strong> {meta.source} · {meta.detail}</div>
        </div>
      </header>

      {isEscape ? (
        <>
          <section className="controls">
            <label className="skill-pick">
              skill&nbsp;
              <select value={skillId} onChange={(e) => changeSkill(e.target.value)}>
                {SKILL_LIST.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <span className="esc-controls-hint">
              Interactive Monte-Carlo — drag ρ to see what an exact cell-differ structurally cannot catch.
            </span>
          </section>
          <EscapeAnalysis />
          <footer className="footer">
            Simulator of ClinAgent (Jaime Yan, medRxiv 2026) · {meta.name} · the escape-rate model complements the race:
            the race shows recall against divergences; this shows the divergence-free failures a differ cannot see.
          </footer>
        </>
      ) : (
        renderRaceUI()
      )}
    </div>
  )

  function renderRaceUI() {
    return (
      <>
      <section className="controls">
        <label className="skill-pick">
          skill&nbsp;
          <select value={skillId} onChange={(e) => changeSkill(e.target.value)} disabled={running}>
            {SKILL_LIST.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <button className="btn primary" onClick={start} disabled={running}>
          {finished ? '↺ Run again' : running ? 'Reviewing…' : '▶ Run the race'}
        </button>
        <button className="btn" onClick={skipToEnd} disabled={finished}>Skip to result</button>
        <button className="btn" onClick={() => reset(true)} disabled={running}>🔀 New run</button>
        <label className="speed">
          speed&nbsp;<input type="range" min="10" max="400" value={speed} onChange={(e) => setSpeed(+e.target.value)} />
          <span className="speed-x">{speed}×</span>
        </label>
        <div className="clock">
          <span className="clock-label">elapsed review time</span>
          <span className="clock-val">{elapsedLabel}</span>
        </div>
      </section>

      <div className="viewtabs">
        <div className="tabs">
          <button className={`tab ${view === 'race' ? 'on' : ''}`} onClick={() => setView('race')}>⚔️ Race</button>
          <button className={`tab ${view === 'doc' ? 'on' : ''}`} onClick={() => setView('doc')}>📋 QC Document</button>
        </div>
        <button className="btn ghost" onClick={() => openDocTab(focusId)}>Open QC document in new tab ↗</button>
      </div>

      {view === 'race' ? (
        <main className="arena">
          <ReviewerPanel
            kind="human"
            title={meta.humanTitle}
            subtitle={meta.humanSub}
            scanVerb={meta.scanVerb}
            unitNoun={meta.unitNoun}
            scanFrac={humanScanFrac}
            currentUnit={humanCurrentUnit}
            totalUnits={totalUnits}
            findings={humanShown}
            falsePositives={humanFP}
            missed={sim.human.result.missed}
            finished={finished}
            done={finished}
            onSelect={selectFinding}
            onOpenExternal={openDocTab}
          />
          <ReviewerPanel
            kind="clinagent"
            title={meta.agentTitle}
            subtitle={meta.agentSub}
            scanVerb={meta.scanVerb}
            unitNoun={meta.unitNoun}
            scanFrac={agentScanFrac}
            currentUnit={agentCurrentUnit}
            totalUnits={totalUnits}
            findings={agentShown}
            falsePositives={[]}
            missed={sim.agent.result.missed}
            finished={finished}
            done={agentDone}
            onSelect={selectFinding}
            onOpenExternal={openDocTab}
          />
        </main>
      ) : (
        <main className="arena-doc">
          <div className="doc-hint">
            Full artifact under QC — every highlighted cell is a planted discrepancy with its validated-reference value
            and an audit mark (🤖 ClinAgent / 🧑‍💻 human). Click a finding in the Race view to jump here.
          </div>
          <QCDocument artifact={sim.artifact} groundTruth={sim.groundTruth} audit={sim.audit} focusId={focusId} />
        </main>
      )}

      {finished && view === 'race' && <VerdictBanner sim={sim} />}

      <section className="scoreboard-wrap">
        <Scoreboard human={sim.human.score} agent={sim.agent.score} />
      </section>

      <footer className="footer">
        Simulator of ClinAgent (Jaime Yan, medRxiv 2026) · {meta.name} · synthetic CDISC Pilot01 data with planted
        items. The data + skill layers are pluggable — additional skills or real CDISC Pilot01 artifacts can be added
        without touching the UI.
      </footer>
      </>
    )
  }
}

function VerdictBanner({ sim }) {
  const { human, agent, verdict } = sim
  const missedCrit = human.score.criticalMissed
  return (
    <section className="verdict">
      <div className="verdict-headline">
        🏆 ClinAgent caught <strong>{agent.score.caught}/{agent.score.totalIssues}</strong>{' '}
        in <strong>{formatDuration(agent.score.elapsedSecRaw)}</strong> — the human professional caught{' '}
        <strong>{human.score.caught}/{human.score.totalIssues}</strong>{' '}
        ({human.score.recallPct}%) in <strong>{formatDuration(human.score.elapsedSecRaw)}</strong>.
      </div>
      <div className="verdict-points">
        <span className="vpt">≈{verdict.speedup.toLocaleString()}× faster</span>
        {missedCrit > 0 ? (
          <span className="vpt danger">{missedCrit} critical item{missedCrit > 1 ? 's' : ''} slipped through manual QC</span>
        ) : (
          <span className="vpt">human caught all criticals — but missed {human.score.missed} lower-severity item{human.score.missed === 1 ? '' : 's'}</span>
        )}
        {verdict.agentClean && <span className="vpt ok">agent: 0 misses · 0 false flags</span>}
      </div>
    </section>
  )
}
