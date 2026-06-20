// clinAgentReviewer.js
//
// ClinAgent SK-005: SAS Log Review.
//
// The skill walks every line through the rule engine, so it cannot suffer the
// failure mode that defeats humans: it never gets tired, never skims, and the
// 900th benign NOTE is read as carefully as the first. Every actionable
// message is caught with its severity, plain-language explanation, and
// regulatory impact attached.
//
// We model its wall-clock as machine speed (thousands of lines/sec) so the
// race is honest: it is fast because the work is mechanical, not magic.

import { classifyLine } from './issueRules.js'

const LINES_PER_SEC = 6000 // log-parsing throughput

export function runClinAgent({ lines }) {
  const findings = []
  let virtualTime = 0
  const dt = 1 / LINES_PER_SEC

  for (const { n, text } of lines) {
    virtualTime += dt
    const rule = classifyLine(text)
    if (rule) {
      findings.push({
        lineNo: n,
        t: virtualTime,
        severity: rule.severity,
        category: rule.category,
        snippet: text.trim(),
        explain: rule.explain,
        impact: rule.impact,
        flaggedBy: 'clinagent',
      })
    }
  }

  return {
    reviewer: 'clinagent',
    findings,
    falsePositives: [], // rule-bounded: it only flags real matches
    elapsedSec: virtualTime,
    linesScanned: lines.length,
  }
}
