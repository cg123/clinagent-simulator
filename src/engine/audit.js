// audit.js — builds the per-item audit trail the QC Document uses:
// for each planted item, did each reviewer catch it?

export function buildAudit(groundTruth, humanResult, agentResult) {
  const humanCaught = new Set(humanResult.findings.map((f) => f.id))
  const agentCaught = new Set(agentResult.findings.map((f) => f.id))
  const map = {}
  for (const g of groundTruth) {
    map[g.id] = {
      human: humanCaught.has(g.id),
      agent: agentCaught.has(g.id),
      severity: g.severity,
    }
  }
  return map
}
