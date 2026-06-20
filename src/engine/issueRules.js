// issueRules.js
//
// The domain knowledge behind ClinAgent SK-005 (SAS Log Review).
//
// In regulated clinical-trial programming, a "clean log" is a deliverable.
// SAS does NOT stop on most data-integrity problems — it keeps running and
// buries the dangerous message as a NOTE among hundreds of harmless NOTEs.
// A reviewer must catch every actionable message; missing one can mean a
// wrong analysis dataset shipped to a regulator.
//
// Each rule encodes: how to detect the message, how severe it is, and WHY it
// matters (the regulatory/data-integrity impact). The "benign" patterns are
// the noise that a good reviewer must read past without flagging.

export const SEVERITY = {
  ERROR: 'ERROR',
  WARNING: 'WARNING',
  NOTE: 'NOTE', // actionable / dangerous NOTE
}

// Order matters: first matching rule wins.
export const ISSUE_RULES = [
  // ---- Hard errors: SAS could not do what was asked --------------------
  {
    id: 'err-generic',
    severity: SEVERITY.ERROR,
    category: 'Execution error',
    test: (line) => /^ERROR[: ]/.test(line) || /^ERROR \d+-\d+:/.test(line),
    explain: 'A statement failed to execute. Output may be missing or wrong.',
    impact: 'Blocking. The step did not run as written.',
  },

  // ---- Warnings: SAS did something, but not what you may have meant -----
  {
    id: 'warn-uninit-merge-overwrite',
    severity: SEVERITY.WARNING,
    category: 'Variable overwrite',
    test: (line) => /^WARNING:.*already exists on file/.test(line),
    explain: 'A variable was redefined; one definition silently overwrote the other.',
    impact: 'Possible wrong values in a derived variable.',
  },
  {
    id: 'warn-macro-unresolved',
    severity: SEVERITY.WARNING,
    category: 'Unresolved macro reference',
    test: (line) => /^WARNING:.*[Aa]pparent symbolic reference .* not resolved/.test(line),
    explain: 'A macro variable did not resolve; literal text was used instead.',
    impact: 'Titles, filters, or paths may be wrong.',
  },
  {
    id: 'warn-multiple-lengths',
    severity: SEVERITY.WARNING,
    category: 'Length mismatch',
    test: (line) => /^WARNING:.*[Mm]ultiple lengths were specified/.test(line),
    explain: 'A variable was given conflicting lengths across datasets.',
    impact: 'Character values may be truncated on concatenation/merge.',
  },
  {
    id: 'warn-generic',
    severity: SEVERITY.WARNING,
    category: 'Warning',
    test: (line) => /^WARNING[: ]/.test(line),
    explain: 'SAS proceeded, but flagged a condition worth reviewing.',
    impact: 'Review to confirm the result is intended.',
  },

  // ---- Dangerous NOTEs: the ones that hide in plain sight ---------------
  {
    id: 'note-uninitialized',
    severity: SEVERITY.NOTE,
    category: 'Uninitialized variable',
    test: (line) => /NOTE: Variable \w+ is uninitialized/.test(line),
    explain: 'A variable was read before being assigned — it is all missing.',
    impact: 'Derived column is silently blank; analysis may drop subjects.',
  },
  {
    id: 'note-merge-repeated-by',
    severity: SEVERITY.NOTE,
    category: 'Many-to-many merge',
    test: (line) => /MERGE statement has more than one data set with repeated BY values/.test(line),
    explain: 'A merge matched repeated BY values — rows were combined unexpectedly.',
    impact: 'Classic cause of duplicated or dropped records in ADaM datasets.',
  },
  {
    id: 'note-char-to-num',
    severity: SEVERITY.NOTE,
    category: 'Implicit type conversion',
    test: (line) => /NOTE: Character values have been converted to numeric/.test(line),
    explain: 'SAS auto-converted character to numeric; non-numeric became missing.',
    impact: 'Silent data loss in a numeric derivation.',
  },
  {
    id: 'note-num-to-char',
    severity: SEVERITY.NOTE,
    category: 'Implicit type conversion',
    test: (line) => /NOTE: Numeric values have been converted to character/.test(line),
    explain: 'SAS auto-converted numeric to character; formatting may differ.',
    impact: 'Joins/compares against this value may silently fail.',
  },
  {
    id: 'note-invalid-data',
    severity: SEVERITY.NOTE,
    category: 'Invalid data',
    test: (line) => /NOTE: Invalid (numeric )?data/.test(line),
    explain: 'A value could not be read under the expected informat.',
    impact: 'Affected observations get missing values.',
  },
  {
    id: 'note-missing-generated',
    severity: SEVERITY.NOTE,
    category: 'Missing values generated',
    test: (line) => /NOTE: Missing values were generated/.test(line),
    explain: 'An operation produced missing values (e.g. divide, log of <=0).',
    impact: 'Records silently drop out of summaries.',
  },
  {
    id: 'note-div-zero',
    severity: SEVERITY.NOTE,
    category: 'Division by zero',
    test: (line) => /NOTE: Division by zero detected/.test(line),
    explain: 'A denominator was zero; result set to missing.',
    impact: 'Rates / change-from-baseline can be wrong or missing.',
  },
  {
    id: 'note-format-truncated',
    severity: SEVERITY.NOTE,
    category: 'Format too small',
    test: (line) => /At least one W\.D format was too small/.test(line) || /NOTE:.*values have been (right )?truncated/.test(line),
    explain: 'A numeric value did not fit its format and was truncated/rounded.',
    impact: 'Displayed values in a TLF may be wrong.',
  },
  {
    id: 'note-math-failed',
    severity: SEVERITY.NOTE,
    category: 'Math operation failed',
    test: (line) => /Mathematical operations could not be performed/.test(line),
    explain: 'An arithmetic op failed on some rows; results set to missing.',
    impact: 'Derivation incomplete for those subjects.',
  },
  {
    id: 'note-zero-obs',
    severity: SEVERITY.NOTE,
    category: 'Empty dataset',
    test: (line) => /NOTE: The data set \S+ has 0 observations/.test(line),
    explain: 'A step produced an empty dataset — usually a filter went wrong.',
    impact: 'Downstream output silently empty.',
  },
]

// Benign, expected log chatter. A skilled reviewer reads past all of this.
// (Used by the human-reviewer model to compute "noise density" / fatigue.)
export const BENIGN_NOTE = /^NOTE: (There were \d+ observations|The data set \S+ has \d+ observation|PROCEDURE \w+ used|\d+ rows|SAS (System|initialization)|Compressing|The infile|Format \S+ (was|has been)|%INCLUDE|Writing (HTML|RTF|ML))/

export function classifyLine(line) {
  for (const rule of ISSUE_RULES) {
    if (rule.test(line)) return rule
  }
  return null
}

export function isBenignNote(line) {
  return BENIGN_NOTE.test(line)
}
