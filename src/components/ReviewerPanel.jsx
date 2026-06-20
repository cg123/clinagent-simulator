import React from 'react'
import Badge from './Badge.jsx'

// One side of the race. `kind` is 'human' or 'clinagent'.
export default function ReviewerPanel({
  kind,
  title,
  subtitle,
  scanVerb,
  unitNoun,
  scanFrac,
  currentUnit,
  totalUnits,
  findings,
  missed,
  falsePositives,
  finished,
  done,
  onSelect,
  onOpenExternal,
}) {
  const isAgent = kind === 'clinagent'
  const jump = (e, id) => {
    e.stopPropagation()
    onOpenExternal?.(id)
  }
  return (
    <div className={`panel ${kind} ${done ? 'done' : ''}`}>
      <div className="panel-head">
        <div className="panel-title">
          <span className="avatar">{isAgent ? '🤖' : '🧑‍💻'}</span>
          <div>
            <h2>{title}</h2>
            <p className="sub">{subtitle}</p>
          </div>
        </div>
        {done && <span className="done-pill">✓ DONE</span>}
      </div>

      <div className="scanbar-wrap">
        <div className="scanbar-meta">
          <span>{scanVerb}…</span>
          <span>
            {currentUnit.toLocaleString()} / {totalUnits.toLocaleString()} {unitNoun}
          </span>
        </div>
        <div className="scanbar">
          <div className={`scanbar-fill ${kind}`} style={{ width: `${Math.min(100, scanFrac * 100)}%` }} />
          <span
            className={`scanbar-horse ${done ? 'finished' : ''}`}
            style={{ left: `${Math.min(100, scanFrac * 100)}%` }}
            title={done ? 'At the finish line' : `${scanVerb}… ${Math.round(scanFrac * 100)}%`}
            aria-hidden="true"
          >
            🐎
          </span>
        </div>
      </div>

      <div className="feed">
        {findings.length === 0 && <div className="feed-empty">No discrepancies flagged yet…</div>}
        {findings.map((f) => (
          <div key={f.id} className={`finding ${onSelect ? 'clickable' : ''}`} onClick={() => onSelect?.(f.id)} title={onSelect ? 'Show in QC document' : undefined}>
            <div className="finding-top">
              <Badge severity={f.severity} />
              <span className="finding-cat">{f.category}</span>
              {onOpenExternal && <button className="jump" onClick={(e) => jump(e, f.id)} title="Open in document tab">↗</button>}
            </div>
            <div className="finding-loc">{f.locator}</div>
            <code className="finding-snippet">{f.snippet}</code>
            {isAgent && (
              <div className="finding-detail">
                <span className="why">{f.explain}</span>
                <span className="impact">↳ {f.impact}</span>
              </div>
            )}
          </div>
        ))}

        {falsePositives?.map((fp) => (
          <div key={fp.id} className="finding fp">
            <div className="finding-top">
              <span className="badge fp-badge">FALSE FLAG</span>
            </div>
            <div className="finding-loc">{fp.locator}</div>
            <code className="finding-snippet">{fp.snippet}</code>
            <div className="finding-detail">
              <span className="why">{fp.note}</span>
            </div>
          </div>
        ))}
      </div>

      {finished && missed?.length > 0 && (
        <div className="missed-box">
          <div className="missed-head">
            ⛔ {missed.length} actionable item{missed.length > 1 ? 's' : ''} missed
          </div>
          {missed.map((m) => (
            <div key={m.id} className={`missed-item ${onSelect ? 'clickable' : ''}`} onClick={() => onSelect?.(m.id)} title={onSelect ? 'Show in QC document' : undefined}>
              <Badge severity={m.severity} />
              <div className="missed-text">
                <span className="missed-loc">{m.locator}</span>
                <span className="missed-reason">— {m.reason}</span>
              </div>
              {onOpenExternal && <button className="jump" onClick={(e) => jump(e, m.id)} title="Open in document tab">↗</button>}
            </div>
          ))}
        </div>
      )}

      {finished && missed?.length === 0 && (
        <div className="missed-box clean">✓ Caught every planted item — output certified clean.</div>
      )}
    </div>
  )
}
