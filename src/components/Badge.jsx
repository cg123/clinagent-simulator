import React from 'react'
import { styleFor } from '../engine/severities.js'

export default function Badge({ severity }) {
  const c = styleFor(severity)
  return (
    <span className="badge" style={{ background: c.bg, color: c.fg, borderColor: c.fg }}>
      {c.label}
    </span>
  )
}
