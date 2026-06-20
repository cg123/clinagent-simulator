// severities.js — shared severity styling + which severities count as "critical"
// for the scoreboard. Spans both skills (SK-005 log review, SK-008 RTF QC).

export const SEVERITY_META = {
  // SK-005 — SAS log review
  ERROR: { label: 'ERROR', fg: '#ff6b6b', bg: '#3a1212', critical: true },
  WARNING: { label: 'WARNING', fg: '#ffc04d', bg: '#3a2c10', critical: false },
  NOTE: { label: 'NOTE ⚠', fg: '#c084fc', bg: '#2a1a3a', critical: true },
  // SK-008 — RTF QC discrepancy classes
  CRITICAL: { label: 'CRITICAL', fg: '#ff6b6b', bg: '#3a1212', critical: true },
  MAJOR: { label: 'MAJOR', fg: '#ffc04d', bg: '#3a2c10', critical: false },
  MINOR: { label: 'MINOR', fg: '#7fd4ff', bg: '#10283a', critical: false },
}

export function styleFor(severity) {
  return SEVERITY_META[severity] || SEVERITY_META.NOTE
}
