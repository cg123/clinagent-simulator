import React from 'react'
import { formatDuration } from '../engine/index.js'

function Stat({ label, human, agent, humanBad, fmt = (x) => x }) {
  return (
    <div className="stat-row">
      <div className="stat-label">{label}</div>
      <div className={`stat-val human ${humanBad ? 'bad' : ''}`}>{fmt(human)}</div>
      <div className="stat-val agent good">{fmt(agent)}</div>
    </div>
  )
}

export default function Scoreboard({ human, agent }) {
  return (
    <div className="scoreboard">
      <div className="stat-row head">
        <div className="stat-label">Scorecard</div>
        <div className="stat-val human">🧑‍💻 Human</div>
        <div className="stat-val agent">🤖 ClinAgent</div>
      </div>
      <Stat label="Items caught" human={`${human.caught}/${human.totalIssues}`} agent={`${agent.caught}/${agent.totalIssues}`} humanBad={human.caught < human.totalIssues} />
      <Stat label="Recall" human={human.recallPct} agent={agent.recallPct} humanBad={human.recallPct < 100} fmt={(x) => `${x}%`} />
      <Stat label="Critical missed" human={human.criticalMissed} agent={agent.criticalMissed} humanBad={human.criticalMissed > 0} />
      <Stat label="False flags" human={human.falsePositives} agent={agent.falsePositives} humanBad={human.falsePositives > 0} />
      <Stat label="Precision" human={human.precisionPct} agent={agent.precisionPct} humanBad={human.precisionPct < 100} fmt={(x) => `${x}%`} />
      <Stat label="Review time" human={human.elapsedSecRaw} agent={agent.elapsedSecRaw} humanBad fmt={formatDuration} />
    </div>
  )
}
