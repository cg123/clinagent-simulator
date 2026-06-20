import React, { useEffect, useMemo, useState } from 'react'
import { styleFor } from '../engine/severities.js'

// The auditable view of the ENTIRE artifact being QC'd. Renders either the full
// TLF package (kind 'tlf') or the full SAS log (kind 'log'), with every planted
// item highlighted in place, its validated-reference value shown, and an audit
// mark for which reviewer caught it.

function AuditMark({ a }) {
  if (!a) return null
  return (
    <span className="auditmark">
      <span className="am ok" title="ClinAgent caught this">🤖✓</span>
      <span className={`am ${a.human ? 'ok' : 'miss'}`} title={a.human ? 'Human caught this' : 'Human MISSED this'}>
        🧑‍💻{a.human ? '✓' : '✗'}
      </span>
    </span>
  )
}

function Legend({ counts }) {
  return (
    <div className="doc-legend">
      <span className="leg-item"><span className="dot" style={{ background: styleFor('CRITICAL').fg }} /> Critical</span>
      <span className="leg-item"><span className="dot" style={{ background: styleFor('MAJOR').fg }} /> Major</span>
      <span className="leg-item"><span className="dot" style={{ background: styleFor('MINOR').fg }} /> Minor</span>
      <span className="leg-sep" />
      <span className="leg-item">🤖✓ ClinAgent caught</span>
      <span className="leg-item ok">🧑‍💻✓ human caught</span>
      <span className="leg-item miss">🧑‍💻✗ human missed</span>
      <span className="leg-sep" />
      <span className="leg-item">{counts.total} planted · human missed <strong className={counts.missed ? 'miss' : ''}>{counts.missed}</strong> ({counts.missedCrit} critical)</span>
    </div>
  )
}

function useFocus(focusId, deps) {
  useEffect(() => {
    if (!focusId) return
    const el = document.getElementById(`disc-${focusId}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('flash')
    const t = setTimeout(() => el.classList.remove('flash'), 1800)
    return () => clearTimeout(t)
  }, [focusId, deps])
}

// ---------- TLF (tables) -----------------------------------------------------
function DiscCell({ cell, audit, focusId, anchor = true }) {
  if (!cell || !cell.discId) {
    return <td className="cell">{cell ? cell.prod : ''}</td>
  }
  const c = styleFor(cell.sev)
  return (
    <td
      id={anchor ? `disc-${cell.discId}` : undefined}
      className={`cell disc ${focusId === cell.discId ? 'focus' : ''}`}
      style={{ background: c.bg, boxShadow: `inset 3px 0 0 ${c.fg}` }}
    >
      <span className="cell-prod" style={{ color: c.fg }}>{cell.prod}</span>
      <span className="cell-ref">QC: {cell.ref}</span>
      <AuditMark a={audit[cell.discId]} />
    </td>
  )
}

function TLFTable({ table, audit, focusId, filter }) {
  const rowHasDisc = (r) => r.kind === 'data' && Object.values(r.cells).some((c) => c.discId)
  const rowMissedByHuman = (r) =>
    r.kind === 'data' && Object.values(r.cells).some((c) => c.discId && audit[c.discId] && !audit[c.discId].human)

  const discCount = table.rows.filter(rowHasDisc).length +
    (table.populationDisc ? 1 : 0) +
    table.cols.filter((c) => c.discId).length +
    table.footnotes.filter((f) => f.discId).length

  // visible body rows under the current filter
  let rows = table.rows
  if (filter === 'disc') rows = rows.filter((r) => r.kind === 'data' && rowHasDisc(r))
  else if (filter === 'missed') rows = rows.filter((r) => r.kind === 'data' && rowMissedByHuman(r))

  // if a filter hides everything and the table has no meta-level disc, skip it
  const metaDisc = table.populationDisc || table.cols.some((c) => c.discId) || table.footnotes.some((f) => f.discId)
  if (filter !== 'all' && rows.length === 0 && !(filter === 'disc' && metaDisc) && !(filter === 'missed' && table.footnotes.some((f) => f.discId && audit[f.discId] && !audit[f.discId].human))) {
    return null
  }

  // anchor each disc id at its first body-cell occurrence (transposed disc spans 2 cells)
  const anchorAt = new Map()
  rows.forEach((r, ri) => {
    if (r.kind !== 'data') return
    table.cols.forEach((c) => {
      const cell = r.cells[c.key]
      if (cell?.discId && !anchorAt.has(cell.discId)) anchorAt.set(cell.discId, `${ri}:${c.key}`)
    })
  })

  const popC = table.populationDisc ? styleFor(table.populationDisc.sev) : null

  return (
    <section className="qc-table">
      <div className="qc-table-head">
        <h3>Table {table.num} &nbsp;<span className="qc-table-name">{table.name}</span></h3>
        <div className="qc-table-meta">
          <span
            id={table.populationDisc ? `disc-${table.populationDisc.discId}` : undefined}
            className={table.populationDisc ? `pop disc ${focusId === table.populationDisc.discId ? 'focus' : ''}` : 'pop'}
            style={table.populationDisc ? { background: popC.bg, color: popC.fg } : undefined}
          >
            {table.population}
            {table.populationDisc && <span className="cell-ref"> QC: {table.populationDisc.ref}</span>}
            {table.populationDisc && <AuditMark a={audit[table.populationDisc.discId]} />}
          </span>
          {discCount > 0 && <span className="disc-badge">{discCount} discrepanc{discCount > 1 ? 'ies' : 'y'}</span>}
        </div>
      </div>

      <div className="qc-table-scroll">
        <table className="tlf">
          <thead>
            <tr>
              <th className="rowlabel">{table.ancova ? 'Treatment' : 'Parameter'}</th>
              {table.cols.map((c) => {
                const cc = c.discId ? styleFor(c.sev) : null
                return (
                  <th
                    key={c.key}
                    id={c.discId ? `disc-${c.discId}` : undefined}
                    className={c.discId ? `disc ${focusId === c.discId ? 'focus' : ''}` : ''}
                    style={c.discId ? { background: cc.bg, color: cc.fg } : undefined}
                  >
                    {c.label}
                    <br />
                    <span className="coln">
                      ({c.nProd ? c.nProd : c.n ? `N=${c.n}` : ''}
                      {c.nRef ? <span className="cell-ref"> QC: {c.nRef}</span> : ''})
                    </span>
                    {c.discId && <AuditMark a={audit[c.discId]} />}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) =>
              r.kind === 'section' ? (
                <tr key={`s${i}`} className="section-row">
                  <td colSpan={table.cols.length + 1}>{r.label}</td>
                </tr>
              ) : (
                <tr key={`r${i}`} className={r.missing ? 'missing-row' : ''}>
                  <td className="rowlabel">
                    {r.label}
                    {r.missing && <span className="missing-tag"> (missing from production)</span>}
                  </td>
                  {table.cols.map((c) => {
                    const cell = r.cells[c.key]
                    const anchor = !cell?.discId || anchorAt.get(cell.discId) === `${i}:${c.key}`
                    return <DiscCell key={c.key} cell={cell} audit={audit} focusId={focusId} anchor={anchor} />
                  })}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>

      <div className="qc-footnotes">
        {table.footnotes.map((f, i) => {
          if (!f.discId) return <div key={i} className="fn">{f.text}</div>
          const fc = styleFor(f.sev)
          return (
            <div
              key={i}
              id={`disc-${f.discId}`}
              className={`fn disc ${focusId === f.discId ? 'focus' : ''}`}
              style={{ background: fc.bg, boxShadow: `inset 3px 0 0 ${fc.fg}` }}
            >
              <span style={{ color: fc.fg }}>{f.text}</span>
              <span className="cell-ref"> QC: {f.ref}</span>
              <AuditMark a={audit[f.discId]} />
            </div>
          )
        })}
      </div>
    </section>
  )
}

// ---------- Log --------------------------------------------------------------
function LogView({ lines, groundTruth, audit, focusId, filter }) {
  const byLine = useMemo(() => {
    const m = new Map()
    for (const g of groundTruth) m.set(g.lineNo, g)
    return m
  }, [groundTruth])

  let shown = lines
  if (filter === 'disc') shown = lines.filter((l) => byLine.has(l.n))
  else if (filter === 'missed') shown = lines.filter((l) => byLine.has(l.n) && audit[byLine.get(l.n).id] && !audit[byLine.get(l.n).id].human)

  return (
    <div className="logdoc">
      {shown.map((l) => {
        const g = byLine.get(l.n)
        if (!g) {
          return (
            <div key={l.n} className="logline">
              <span className="ln">{l.n}</span>
              <span className="lt">{l.text}</span>
            </div>
          )
        }
        const c = styleFor(g.severity)
        return (
          <div
            key={l.n}
            id={`disc-${g.id}`}
            className={`logline issue ${focusId === g.id ? 'focus' : ''}`}
            style={{ background: c.bg, boxShadow: `inset 3px 0 0 ${c.fg}` }}
          >
            <span className="ln">{l.n}</span>
            <span className="lt" style={{ color: c.fg }}>{l.text}</span>
            <span className="logmeta">
              <span className="logcat">{g.category}</span>
              <AuditMark a={audit[g.id]} />
            </span>
          </div>
        )
      })}
    </div>
  )
}

// ---------- shell ------------------------------------------------------------
export default function QCDocument({ artifact, groundTruth, audit, focusId }) {
  const [filter, setFilter] = useState('all')
  useFocus(focusId, filter)

  const counts = useMemo(() => {
    const total = groundTruth.length
    const missedItems = groundTruth.filter((g) => audit[g.id] && !audit[g.id].human)
    return {
      total,
      missed: missedItems.length,
      missedCrit: missedItems.filter((g) => g.severity === 'CRITICAL').length,
    }
  }, [groundTruth, audit])

  return (
    <div className="qcdoc">
      <div className="qc-toolbar">
        <Legend counts={counts} />
        <div className="qc-filters">
          {[
            ['all', 'Full document'],
            ['disc', 'Discrepancies only'],
            ['missed', 'Missed by human'],
          ].map(([k, label]) => (
            <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {artifact.kind === 'tlf' ? (
        artifact.tables.map((t) => (
          <TLFTable key={t.idx} table={t} audit={audit} focusId={focusId} filter={filter} />
        ))
      ) : (
        <LogView lines={artifact.lines} groundTruth={groundTruth} audit={audit} focusId={focusId} filter={filter} />
      )}
    </div>
  )
}
