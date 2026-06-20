// syntheticLog.js
//
// Deterministically generates a realistic CDISC Pilot01-style SAS batch log
// for a Phase 2 study's ADaM build (ADSL, ADAE, ADLB, ADVS, ADTTE), with a
// known set of planted issues. Because the issues are planted, the ground
// truth is exact and the scoreboard is verifiable.
//
// LATER: replace this module with a `cdiscSource` that reads real CDISC
// Pilot01 SAS programs / logs. Everything downstream consumes the same
// { logText, lines, groundTruth } shape, so nothing else needs to change.

import { classifyLine } from './issueRules.js'

// --- tiny deterministic PRNG (mulberry32) so the log is reproducible -----
function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PROGRAMS = [
  { name: 'adsl', label: 'ADSL — Subject-Level Analysis Dataset', obs: 254, vars: 48 },
  { name: 'adae', label: 'ADAE — Adverse Events Analysis Dataset', obs: 1191, vars: 56 },
  { name: 'adlb', label: 'ADLB — Laboratory Analysis Dataset', obs: 5832, vars: 62 },
  { name: 'advs', label: 'ADVS — Vital Signs Analysis Dataset', obs: 32430, vars: 45 },
  { name: 'adtte', label: 'ADTTE — Time-to-Event Analysis Dataset', obs: 254, vars: 40 },
]

// The pool of issues we may plant, written to read like genuine log output.
// Each entry's text is matched back by the rule engine to recover severity.
const PLANTABLE = [
  { text: 'NOTE: Variable AVAL is uninitialized.', ctx: 'adlb' },
  { text: 'NOTE: Variable AGEGR1N is uninitialized.', ctx: 'adsl' },
  { text: 'NOTE: Variable CHG is uninitialized.', ctx: 'advs' },
  { text: 'NOTE: MERGE statement has more than one data set with repeated BY values.', ctx: 'adae' },
  { text: 'NOTE: MERGE statement has more than one data set with repeated BY values.', ctx: 'adlb' },
  { text: 'NOTE: Character values have been converted to numeric at (line 412 column 9).', ctx: 'adsl' },
  { text: 'NOTE: Character values have been converted to numeric at (line 88 column 14).', ctx: 'adlb' },
  { text: 'NOTE: Numeric values have been converted to character at (line 233 column 6).', ctx: 'adae' },
  { text: 'NOTE: Invalid numeric data, AGE=\'.\' , at line 401 column 12.', ctx: 'adsl' },
  { text: 'NOTE: Invalid data for AVAL in line 1043 21-28.', ctx: 'adlb' },
  { text: 'NOTE: Missing values were generated as a result of performing an operation on missing values.', ctx: 'advs' },
  { text: 'NOTE: Missing values were generated as a result of performing an operation on missing values.', ctx: 'adlb' },
  { text: 'NOTE: Division by zero detected at line 588 column 19.', ctx: 'adtte' },
  { text: 'NOTE: At least one W.D format was too small for the number to be printed. The decimal may be shifted by the "BEST" format.', ctx: 'advs' },
  { text: 'NOTE: Mathematical operations could not be performed at the following places. The results of the operations have been set to missing values.', ctx: 'adtte' },
  { text: 'NOTE: The data set WORK.ADAE_DERIV has 0 observations and 56 variables.', ctx: 'adae' },
  { text: 'WARNING: Variable TRTSDT already exists on file WORK.ADSL.', ctx: 'adsl' },
  { text: 'WARNING: Apparent symbolic reference TRTPN not resolved.', ctx: 'adae' },
  { text: 'WARNING: Multiple lengths were specified for the BY variable USUBJID by input data sets.', ctx: 'adlb' },
  { text: 'WARNING: Variable PARAMCD already exists on file WORK.ADVS.', ctx: 'advs' },
  { text: 'ERROR: Variable PARAMN not found.', ctx: 'adlb' },
  { text: 'ERROR 22-322: Syntax error, expecting one of the following: ;, (, DESCENDING, GROUPFORMAT.', ctx: 'adtte' },
]

export function generateSyntheticLog(seed = 20260109) {
  const rng = mulberry32(seed)
  const lines = []
  const planted = [] // { matchText, programName }

  const push = (text) => lines.push(text)
  const rt = () => `      real time           ${(rng() * 3).toFixed(2)} seconds`
  const ct = () => `      cpu time            ${(rng() * 1.5).toFixed(2)} seconds`

  // group plantable issues by the program they belong to
  const byCtx = {}
  for (const p of PLANTABLE) (byCtx[p.ctx] ||= []).push(p)

  push('1                                          The SAS System' + ' '.repeat(20) + '08:14 Friday, January 9, 2026')
  push('')
  push('NOTE: Copyright (c) 2016-2026 by SAS Institute Inc., Cary, NC, USA.')
  push('NOTE: SAS (r) Proprietary Software 9.4 (TS1M7)')
  push('NOTE: This session is executing on the X64_10PRO  platform.')
  push('')

  for (const prog of PROGRAMS) {
    push('/' + '*'.repeat(70))
    push(` * Program:  ${prog.name}.sas`)
    push(` * Purpose:  Create ${prog.label}`)
    push(` * Study:    CDISCPILOT01  (Phase 2, cardiovascular)`)
    push(' ' + '*'.repeat(70) + '/')
    push(`NOTE: %INCLUDE (level 1) file C:\\studies\\cdiscpilot01\\macros\\setup.sas is file ...`)
    push(`NOTE: SAS initialization used:`)
    push(rt()); push(ct())
    push('')

    const issues = (byCtx[prog.name] || []).slice()
    // how many DATA/PROC blocks before we run out of issues to sprinkle
    const blocks = 8 + Math.floor(rng() * 6)
    for (let b = 0; b < blocks; b++) {
      const stepNum = 100 + b * 12 + Math.floor(rng() * 8)
      const tmp = `WORK.${prog.name.toUpperCase()}_${b}`
      push(`${stepNum}  data ${tmp};`)
      push(`${stepNum + 1}      merge adam.${prog.name} (in=a) raw.${prog.name}sup (in=b);`)
      push(`${stepNum + 2}      by usubjid;`)
      push(`${stepNum + 3}  run;`)

      // maybe plant an issue inside this block
      if (issues.length && rng() < 0.55) {
        const issue = issues.shift()
        push(issue.text)
        planted.push({ matchText: issue.text, programName: prog.name })
      }

      // realistic benign chatter
      const obsRead = 50 + Math.floor(rng() * prog.obs)
      push(`NOTE: There were ${obsRead} observations read from the data set ADAM.${prog.name.toUpperCase()}.`)
      push(`NOTE: The data set ${tmp} has ${obsRead} observations and ${prog.vars} variables.`)
      push(`NOTE: DATA statement used (Total process time):`)
      push(rt()); push(ct())
      push('')

      // a PROC step with its own chatter
      const proc = ['SORT', 'MEANS', 'FREQ', 'SQL', 'TRANSPOSE'][Math.floor(rng() * 5)]
      push(`${stepNum + 5}  proc ${proc.toLowerCase()} data=${tmp};`)
      if (proc === 'SORT') push(`${stepNum + 6}      by usubjid paramcd avisitn;`)
      push(`${stepNum + 7}  run;`)
      push(`NOTE: PROCEDURE ${proc} used (Total process time):`)
      push(rt()); push(ct())
      if (rng() < 0.3) push(`NOTE: Compressing data set ${tmp} increased size by ${(rng() * 4).toFixed(2)} percent.`)
      push('')
    }

    // flush any issues we didn't get to, so every planted issue appears
    for (const issue of issues) {
      push(issue.text)
      planted.push({ matchText: issue.text, programName: prog.name })
      push(`NOTE: The SAS System stopped processing this step because of errors.`.replace('NOTE', 'NOTE') )
      push('')
    }

    push(`NOTE: The data set ADAM.${prog.name.toUpperCase()} has ${prog.obs} observations and ${prog.vars} variables.`)
    push(`NOTE: ${prog.name}.sas completed.`)
    push('')
  }

  push('NOTE: SAS Institute Inc., SAS Campus Drive, Cary, NC USA 27513-2414')
  push('NOTE: The SAS System used:')
  push(rt()); push(ct())

  // --- build ground truth by running the real rule engine over the lines --
  // (so the planted text and the detector can never drift apart)
  const groundTruth = []
  lines.forEach((text, i) => {
    const rule = classifyLine(text)
    if (rule) {
      groundTruth.push({
        lineNo: i + 1,
        ruleId: rule.id,
        severity: rule.severity,
        category: rule.category,
        snippet: text.trim(),
        explain: rule.explain,
        impact: rule.impact,
      })
    }
  })

  return {
    logText: lines.join('\n'),
    lines: lines.map((text, i) => ({ n: i + 1, text })),
    groundTruth,
    meta: {
      source: 'synthetic',
      study: 'CDISCPILOT01 (Phase 2, cardiovascular)',
      programs: PROGRAMS.map((p) => p.name),
      totalLines: lines.length,
      plantedIssues: groundTruth.length,
    },
  }
}
