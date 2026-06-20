// generateTLF.js
//
// Builds a realistic CDISC Pilot01-style TLF package for SK-008 QC and renders
// it as FULL TABLES (production values shown, reference values attached to every
// discrepancy) so a human can audit the entire artifact, see exactly where each
// error is, and check it against the validated reference.
//
// Two products come out of one source of truth (the discrepancy POOL):
//   • groundTruth — the flat finding list the reviewers/scoring consume.
//   • tables       — the full renderable document (every row & cell), with each
//                    planted discrepancy linked back to its finding id.
// Because they share the POOL, the scoreboard and the document can never drift.

// deterministic PRNG so the rendered package is identical in every tab
function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// arm columns (CDISC Pilot01: 86 / 84 / 84 = 254)
const ARM = [
  { key: 'PBO', label: 'Placebo', n: 86 },
  { key: 'X54', label: 'Xanomeline 54mg', n: 84 },
  { key: 'X81', label: 'Xanomeline 81mg', n: 84 },
  { key: 'TOT', label: 'Total', n: 254 },
]
// ANCOVA columns
const ACOL = [
  { key: 'LSM', label: 'LS Mean (SE)' },
  { key: 'DIFF', label: 'Difference vs Placebo' },
  { key: 'CI', label: '95% CI' },
  { key: 'PVAL', label: 'p-value' },
]

export const TABLES_SHELL = [
  { idx: 0, num: '14.1.1', name: 'Demographic and Baseline Characteristics', pop: 'Safety Population' },
  { idx: 1, num: '14.1.2', name: 'Subject Disposition', pop: 'Safety Population' },
  { idx: 2, num: '14.1.3', name: 'Study Drug Exposure', pop: 'Safety Population' },
  { idx: 3, num: '14.2.1', name: 'Treatment-Emergent AEs by SOC and Preferred Term', pop: 'Safety Population', big: true },
  { idx: 4, num: '14.2.2', name: 'TEAEs by Maximum Severity', pop: 'Safety Population' },
  { idx: 5, num: '14.2.3', name: 'TEAEs Leading to Discontinuation', pop: 'Safety Population' },
  { idx: 6, num: '14.3.1', name: 'Change from Baseline in Vital Signs', pop: 'Safety Population' },
  { idx: 7, num: '14.3.2', name: 'Laboratory Shift Table — Hematology', pop: 'Safety Population', big: true },
  { idx: 8, num: '14.3.3', name: 'Laboratory Shift Table — Chemistry', pop: 'Safety Population', big: true },
  { idx: 9, num: '14.4.1', name: 'ANCOVA of Change from Baseline in Diastolic BP', pop: 'Intent-to-Treat Population', ancova: true },
  { idx: 10, num: '14.4.2', name: 'ANCOVA of Change from Baseline in Systolic BP', pop: 'Intent-to-Treat Population', ancova: true },
  { idx: 11, num: '14.1.4', name: 'Important Protocol Deviations', pop: 'Intent-to-Treat Population' },
]

const TYPE_EXPLAIN = {
  value: 'Cell value differs from the validated reference.',
  percent: 'Count matches but the percentage differs (wrong denominator/rounding).',
  rounding: 'Value rounded inconsistently with the SAP convention.',
  transposed: 'Treatment columns transposed — values attributed to the wrong arm.',
  'missing-row': 'A category row present in the reference is missing from production.',
  'total-mismatch': 'A subtotal/total does not reconcile with its components.',
  denominator: 'Column header N differs — every percentage in the column is affected.',
  footnote: 'Footnote / metadata text differs from the reference.',
  population: 'Analysis population label differs from the reference.',
  format: 'Display precision / formatting differs from the shell.',
  alignment: 'Cell alignment differs from the shell.',
}

// --- the planted discrepancies (single source of truth) -------------------
// place: 'cell' | 'acell' | 'header-n' | 'footnote' | 'population' |
//        'missing-row' | 'transposed'
const POOL = [
  { t: 0, place: 'cell', row: 'Mean age, years (SD)', col: 'PBO', sev: 'CRITICAL', type: 'value', subtle: true, prod: '75.2 (8.95)', ref: '75.2 (8.59)', impact: 'Reported baseline variability is wrong.' },
  { t: 0, place: 'cell', row: 'Age ≥65, n (%)', col: 'X81', sev: 'MAJOR', type: 'percent', subtle: true, prod: '42 (49.4)', ref: '42 (50.0)', impact: 'Percentage computed on the wrong denominator.' },
  { t: 0, place: 'cell', row: 'Female, n (%)', col: 'TOT', sev: 'MINOR', type: 'format', subtle: true, prod: '143 (53)', ref: '143 (53.0)', impact: 'Decimal precision differs from the shell.' },
  { t: 0, place: 'header-n', col: 'X54', sev: 'CRITICAL', type: 'denominator', subtle: false, prod: 'N=85', ref: 'N=84', impact: 'Wrong column N — every percentage in the arm is off.' },
  { t: 0, place: 'missing-row', row: 'Ethnicity: Hispanic or Latino, n (%)', col: 'TOT', sev: 'MAJOR', type: 'missing-row', subtle: false, prod: '— (row absent)', ref: '12 (4.7)', impact: 'A demographic category dropped from the table.' },
  { t: 1, place: 'cell', row: 'Completed study, n (%)', col: 'TOT', sev: 'MAJOR', type: 'rounding', subtle: true, prod: '220 (86.6)', ref: '220 (86.7)', impact: 'Rounding inconsistent with SAP convention.' },
  { t: 1, place: 'cell', row: 'Discontinued: Adverse Event, n (%)', col: 'PBO', sev: 'CRITICAL', type: 'value', subtle: false, prod: '10 (11.5)', ref: '8 (9.2)', impact: 'Discontinuation count overstated for placebo.' },
  { t: 1, place: 'footnote', row: 'Database cutoff', col: '—', sev: 'CRITICAL', type: 'footnote', subtle: false, prod: 'Database cutoff: 01OCT2013', ref: 'Database cutoff: 01MAR2014', impact: 'Wrong data cutoff date cited on the output.' },
  { t: 2, place: 'cell', row: 'Mean exposure, days (SD)', col: 'X81', sev: 'CRITICAL', type: 'value', subtle: false, prod: '182.4 (40.1)', ref: '128.4 (40.1)', impact: 'Mean exposure has transposed digits.' },
  { t: 3, place: 'cell', row: 'Cardiac disorders / Bradycardia', col: 'X54', sev: 'CRITICAL', type: 'value', subtle: true, prod: '3 (3.4)', ref: '5 (5.7)', impact: 'Cardiac AE count understated (deep in AE table).' },
  { t: 3, place: 'cell', row: 'Gastrointestinal disorders / Nausea', col: 'PBO', sev: 'MAJOR', type: 'value', subtle: true, prod: '6 (6.9)', ref: '5 (5.7)', impact: 'AE count off by one.' },
  { t: 3, place: 'cell', row: 'Nervous system disorders / Dizziness', col: 'TOT', sev: 'MAJOR', type: 'percent', subtle: true, prod: '40 (15.6)', ref: '40 (15.7)', impact: 'Percentage rounding deep in the AE table.' },
  { t: 3, place: 'cell', row: 'Skin and subcutaneous tissue disorders / Pruritus', col: 'X81', sev: 'CRITICAL', type: 'value', subtle: false, prod: '11 (12.9)', ref: '1 (1.2)', impact: 'Pruritus count grossly overstated.' },
  { t: 3, place: 'cell', row: 'General disorders — SOC subtotal, n (%)', col: 'X54', sev: 'MAJOR', type: 'total-mismatch', subtle: true, prod: '31 (35.6)', ref: '29 (33.3)', impact: 'SOC subtotal does not match its preferred terms.' },
  { t: 4, place: 'cell', row: 'Severe, n (%)', col: 'X81', sev: 'CRITICAL', type: 'value', subtle: false, prod: '4 (4.7)', ref: '7 (8.2)', impact: 'Severe-AE count understated.' },
  { t: 5, place: 'cell', row: 'Total discontinued for AE, n (%)', col: 'X54', sev: 'MAJOR', type: 'percent', subtle: true, prod: '9 (10.3)', ref: '9 (10.6)', impact: 'Percentage base inconsistent.' },
  { t: 6, place: 'transposed', row: 'DBP, Week 24, LS Mean', cols: ['X54', 'X81'], sev: 'CRITICAL', type: 'transposed', subtle: false, prod: '-2.9 | -4.1', ref: '-4.1 | -2.9', impact: 'Treatment columns swapped — wrong arm attribution.' },
  { t: 6, place: 'cell', row: 'SBP, Week 24, Mean (SD)', col: 'PBO', sev: 'MINOR', type: 'format', subtle: true, prod: '-1.3 (12.4)', ref: '-1.3 (12.40)', impact: 'Trailing decimal precision differs.' },
  { t: 7, place: 'cell', row: 'Hemoglobin: Normal → High', col: 'X81', sev: 'MAJOR', type: 'value', subtle: true, prod: '12', ref: '21', impact: 'Shift count has transposed digits.' },
  { t: 7, place: 'cell', row: 'Hemoglobin: Low → Normal', col: 'PBO', sev: 'MINOR', type: 'alignment', subtle: true, prod: '· 7', ref: '7', impact: 'Cell misaligned relative to the shell.' },
  { t: 8, place: 'cell', row: 'ALT: High → Normal', col: 'TOT', sev: 'CRITICAL', type: 'value', subtle: true, prod: '34', ref: '43', impact: 'Chemistry shift count transposed (deep table).' },
  { t: 9, place: 'acell', row: 'Xanomeline 81mg', col: 'DIFF', sev: 'CRITICAL', type: 'value', subtle: false, prod: '-3.2', ref: '-2.3', impact: 'Treatment-effect estimate is wrong.' },
  { t: 9, place: 'acell', row: 'Xanomeline 81mg', col: 'PVAL', sev: 'CRITICAL', type: 'value', subtle: true, prod: '0.048', ref: '0.084', impact: 'Crosses 0.05 — flips statistical significance.' },
  { t: 9, place: 'acell', row: 'Xanomeline 81mg', col: 'CI', sev: 'MAJOR', type: 'value', subtle: true, prod: '(-5.1, -1.3)', ref: '(-5.1, -0.9)', impact: 'Confidence-interval upper bound is wrong.' },
  { t: 10, place: 'population', col: '—', sev: 'CRITICAL', type: 'population', subtle: false, prod: 'Safety Population', ref: 'Intent-to-Treat Population', impact: 'Wrong analysis population labeled on an efficacy table.' },
  { t: 10, place: 'acell', row: 'Xanomeline 54mg', col: 'LSM', sev: 'MINOR', type: 'format', subtle: true, prod: '-2.10 (0.9)', ref: '-2.10 (0.90)', impact: 'Standard-error precision differs.' },
  { t: 11, place: 'cell', row: 'Major deviation: Inclusion criteria', col: 'PBO', sev: 'MAJOR', type: 'value', subtle: true, prod: '3', ref: '2', impact: 'Protocol-deviation count off by one.' },
  { t: 11, place: 'footnote', row: 'Output generated', col: '—', sev: 'MINOR', type: 'footnote', subtle: true, prod: 'Output generated: 12FEB2014', ref: 'Output generated: 21FEB2014', impact: 'Footnote run-date typo.' },
]

// --- per-table row shells (filler rows are added procedurally) -------------
const SHELLS = {
  0: { sections: [
    { head: 'Age (years)', rows: ['Mean age, years (SD)', 'Median age, years', 'Min, Max', 'Age ≥65, n (%)', 'Age <65, n (%)'] },
    { head: 'Sex', rows: ['Male, n (%)', 'Female, n (%)'] },
    { head: 'Race', rows: ['White, n (%)', 'Black or African American, n (%)', 'Asian, n (%)', 'Ethnicity: Hispanic or Latino, n (%)'] },
    { head: 'Baseline measures', rows: ['Mean weight, kg (SD)', 'Mean height, cm (SD)', 'Mean BMI, kg/m² (SD)', 'Mean baseline DBP, mmHg (SD)'] },
  ] },
  1: { sections: [
    { head: null, rows: ['Subjects randomized, n', 'Completed study, n (%)', 'Discontinued, n (%)', 'Discontinued: Adverse Event, n (%)', 'Discontinued: Lack of Efficacy, n (%)', 'Discontinued: Withdrawal by Subject, n (%)', 'Discontinued: Lost to Follow-up, n (%)'] },
  ] },
  2: { sections: [
    { head: null, rows: ['Mean exposure, days (SD)', 'Median exposure, days', 'Total subject-years', 'Exposure ≥ 12 weeks, n (%)', 'Exposure ≥ 24 weeks, n (%)'] },
  ] },
  4: { sections: [
    { head: 'Maximum severity', rows: ['Mild, n (%)', 'Moderate, n (%)', 'Severe, n (%)', 'Life-threatening, n (%)'] },
  ] },
  5: { sections: [
    { head: null, rows: ['Total discontinued for AE, n (%)', 'Nervous system disorders / Dizziness, n (%)', 'Cardiac disorders / Bradycardia, n (%)', 'GI disorders / Nausea, n (%)', 'General disorders / Fatigue, n (%)'] },
  ] },
  6: { sections: [
    { head: 'Systolic BP (mmHg)', rows: ['SBP, Week 12, Mean (SD)', 'SBP, Week 24, Mean (SD)', 'SBP, Week 24, LS Mean'] },
    { head: 'Diastolic BP (mmHg)', rows: ['DBP, Week 12, Mean (SD)', 'DBP, Week 24, Mean (SD)', 'DBP, Week 24, LS Mean'] },
    { head: 'Heart rate (bpm)', rows: ['HR, Week 24, Mean (SD)', 'HR, Week 24, LS Mean'] },
  ] },
  7: { sections: [
    { head: 'Hemoglobin shift (baseline → end of study)', rows: ['Hemoglobin: Normal → Normal', 'Hemoglobin: Normal → High', 'Hemoglobin: Normal → Low', 'Hemoglobin: Low → Normal', 'Hemoglobin: High → Normal'] },
    { head: 'Platelets shift', rows: ['Platelets: Normal → Normal', 'Platelets: Normal → Low', 'Platelets: Low → Normal'] },
    { head: 'WBC shift', rows: ['WBC: Normal → Normal', 'WBC: Normal → High', 'WBC: High → Normal'] },
  ] },
  8: { sections: [
    { head: 'ALT shift (baseline → end of study)', rows: ['ALT: Normal → Normal', 'ALT: Normal → High', 'ALT: High → Normal'] },
    { head: 'Creatinine shift', rows: ['Creatinine: Normal → Normal', 'Creatinine: Normal → High', 'Creatinine: High → Normal'] },
    { head: 'Glucose shift', rows: ['Glucose: Normal → Normal', 'Glucose: Normal → High', 'Glucose: High → Normal', 'Glucose: Low → Normal'] },
  ] },
  11: { sections: [
    { head: null, rows: ['Subjects with ≥1 important deviation, n (%)', 'Major deviation: Inclusion criteria', 'Major deviation: Exclusion criteria', 'Major deviation: Prohibited medication', 'Minor deviation: Visit window', 'Minor deviation: Missing assessment'] },
  ] },
}

// filler AE preferred-term pool for the big SOC/PT table (idx 3)
const AE_SOCS = [
  { soc: 'Cardiac disorders', pts: ['Atrial fibrillation', 'Bradycardia', 'Palpitations', 'Tachycardia', 'Cardiac failure', 'Angina pectoris'] },
  { soc: 'Gastrointestinal disorders', pts: ['Nausea', 'Diarrhoea', 'Vomiting', 'Constipation', 'Dyspepsia', 'Abdominal pain', 'Dry mouth', 'Flatulence'] },
  { soc: 'Nervous system disorders', pts: ['Dizziness', 'Headache', 'Somnolence', 'Tremor', 'Syncope', 'Paraesthesia', 'Dysgeusia'] },
  { soc: 'Skin and subcutaneous tissue disorders', pts: ['Pruritus', 'Rash', 'Erythema', 'Hyperhidrosis', 'Dermatitis', 'Urticaria'] },
  { soc: 'General disorders', pts: ['Fatigue', 'Asthenia', 'Pyrexia', 'Oedema peripheral', 'Chest pain', 'Malaise', 'Gait disturbance'] },
  { soc: 'Investigations', pts: ['Weight decreased', 'Blood pressure increased', 'Heart rate increased', 'Alanine aminotransferase increased', 'Blood glucose increased'] },
  { soc: 'Psychiatric disorders', pts: ['Insomnia', 'Anxiety', 'Depression', 'Agitation', 'Confusional state'] },
  { soc: 'Respiratory, thoracic and mediastinal disorders', pts: ['Cough', 'Dyspnoea', 'Nasal congestion', 'Epistaxis'] },
  { soc: 'Musculoskeletal and connective tissue disorders', pts: ['Arthralgia', 'Back pain', 'Myalgia', 'Muscle spasms', 'Pain in extremity'] },
  { soc: 'Infections and infestations', pts: ['Nasopharyngitis', 'Urinary tract infection', 'Upper respiratory tract infection', 'Sinusitis'] },
  { soc: 'Metabolism and nutrition disorders', pts: ['Decreased appetite', 'Hyperkalaemia', 'Dehydration'] },
]

function fmtForLabel(label) {
  return /\b(Mean|Median|SD|days|kg|cm|BMI|mmHg|years|subject-years|LS Mean)\b/.test(label) && !/n \(%\)/.test(label)
    ? 'meansd'
    : /, n$|randomized, n$/.test(label)
    ? 'count'
    : 'npct'
}

function fillerCell(rng, fmt, colN) {
  if (fmt === 'meansd') {
    const m = (rng() * 180 + 10).toFixed(1)
    const sd = (rng() * 18 + 2).toFixed(2)
    return `${m} (${sd})`
  }
  if (fmt === 'count') return `${Math.round(rng() * colN)}`
  const n = Math.round(rng() * colN * 0.4)
  return `${n} (${((n / colN) * 100).toFixed(1)})`
}

export function generateTLF() {
  const rng = mulberry32(987654321)

  // group discrepancies by table & by row for quick overlay
  const discByTable = {}
  POOL.forEach((d, i) => {
    const id = `d${i + 1}`
    ;(discByTable[d.t] ||= []).push({ ...d, id })
  })

  const groundTruth = []
  const tables = []
  let totalCells = 0

  for (const shell of TABLES_SHELL) {
    const discs = discByTable[shell.idx] || []
    const findDisc = (pred) => discs.find(pred)

    // columns (apply header-N discrepancy if present)
    const cols = (shell.ancova ? ACOL : ARM).map((c) => ({ ...c }))
    let popDisc = null
    const footnotes = []

    const table = {
      idx: shell.idx,
      num: shell.num,
      name: shell.name,
      population: shell.pop,
      big: !!shell.big,
      ancova: !!shell.ancova,
      cols,
      rows: [],
      footnotes,
      populationDisc: null,
    }

    // helper to register a discrepancy into the flat groundTruth list
    const register = (d, locator) => {
      groundTruth.push({
        id: d.id,
        tableIdx: shell.idx,
        bigTable: !!shell.big,
        severity: d.sev,
        category: d.type,
        locator,
        snippet: `production:  ${d.prod}        QC reference:  ${d.ref}`,
        explain: TYPE_EXPLAIN[d.type] || 'Differs from the validated reference.',
        impact: d.impact,
        subtle: !!d.subtle,
      })
    }

    // header-N discrepancy
    const hN = findDisc((d) => d.place === 'header-n')
    if (hN) {
      const c = cols.find((x) => x.key === hN.col)
      c.nProd = hN.prod
      c.nRef = hN.ref
      c.discId = hN.id
      c.sev = hN.sev
      register(hN, `T${shell.num} · column header (${c.label}) · ${hN.prod} vs ${hN.ref}`)
    }
    // population discrepancy
    const popD = findDisc((d) => d.place === 'population')
    if (popD) {
      table.population = popD.prod
      table.populationDisc = { discId: popD.id, prod: popD.prod, ref: popD.ref, sev: popD.sev }
      register(popD, `T${shell.num} · population label · ${popD.prod} vs ${popD.ref}`)
    }
    // footnotes (+ footnote discrepancies)
    footnotes.push({ text: `Population: ${table.population}.` })
    for (const fd of discs.filter((d) => d.place === 'footnote')) {
      footnotes.push({ text: fd.prod, ref: fd.ref, discId: fd.id, sev: fd.sev })
      register(fd, `T${shell.num} · footnote · "${fd.prod}"`)
    }
    footnotes.push({ text: 'Percentages based on the number of subjects in each treatment arm.' })

    // ---- build data rows -------------------------------------------------
    const valueCols = cols // all columns carry a value in the body
    const pushDataRow = (label, opts = {}) => {
      const fmt = opts.fmt || (shell.ancova ? 'ancova' : fmtForLabel(label))
      const rowDiscs = discs.filter((d) => (d.place === 'cell' || d.place === 'acell') && d.row === label)
      const transD = discs.find((d) => d.place === 'transposed' && d.row === label)
      const cells = {}
      for (const col of valueCols) {
        let prod, ref, discId, sev
        const cd = rowDiscs.find((d) => d.col === col.key)
        if (cd) {
          prod = cd.prod
          ref = cd.ref
          discId = cd.id
          sev = cd.sev
        } else if (transD && transD.cols.includes(col.key)) {
          // transposed: split "a | b" across the two columns, ref is the swap
          const pa = transD.prod.split('|').map((s) => s.trim())
          const ra = transD.ref.split('|').map((s) => s.trim())
          const k = transD.cols.indexOf(col.key)
          prod = pa[k]
          ref = ra[k]
          discId = transD.id
          sev = transD.sev
        } else {
          prod = fillerCell(rng, shell.ancova ? 'ancova' : fmt, col.n || 84)
          ref = prod
        }
        cells[col.key] = { prod, ref, discId, sev }
      }
      table.rows.push({ kind: 'data', label, cells })
      totalCells += valueCols.length
      // register cell-level discrepancies
      for (const cd of rowDiscs) {
        const col = valueCols.find((c) => c.key === cd.col)
        register(cd, `T${shell.num} · ${label} · ${col ? col.label : cd.col}`)
      }
      if (transD) register(transD, `T${shell.num} · ${label} · ${transD.cols.join(' / ')} (transposed)`)
    }

    if (shell.ancova) {
      // ANCOVA: rows are arms; columns are LSM/DIFF/CI/PVAL
      for (const armLabel of ['Placebo', 'Xanomeline 54mg', 'Xanomeline 81mg']) {
        pushDataRow(armLabel, { fmt: 'ancova' })
      }
    } else if (shell.idx === 3) {
      // big AE table: subjects-with-any-AE, then SOC sections with PTs
      pushDataRow('Subjects with ≥1 TEAE, n (%)')
      for (const grp of AE_SOCS) {
        table.rows.push({ kind: 'section', label: grp.soc })
        // SOC subtotal discrepancy row, if any
        const subtotal = discs.find((d) => d.row.startsWith(grp.soc) && d.row.includes('subtotal'))
        if (subtotal) pushDataRow(subtotal.row)
        for (const pt of grp.pts) {
          const full = `${grp.soc} / ${pt}`
          pushDataRow(full)
        }
      }
    } else {
      const sh = SHELLS[shell.idx]
      for (const sec of sh.sections) {
        if (sec.head) table.rows.push({ kind: 'section', label: sec.head })
        for (const label of sec.rows) pushDataRow(label)
      }
    }

    // missing-row discrepancies (render an explicit "missing" row for audit)
    for (const md of discs.filter((d) => d.place === 'missing-row')) {
      const cells = {}
      for (const col of valueCols) {
        cells[col.key] =
          col.key === md.col ? { prod: '—', ref: md.ref, discId: md.id, sev: md.sev } : { prod: '—', ref: '—' }
      }
      table.rows.push({ kind: 'data', label: md.row, cells, missing: true })
      totalCells += valueCols.length
      register(md, `T${shell.num} · ${md.row} · (row missing from production)`)
    }

    tables.push(table)
  }

  return {
    groundTruth,
    totalCells,
    tables,
    meta: {
      source: 'synthetic',
      study: 'CDISCPILOT01 (Phase 2, cardiovascular)',
      tableCount: tables.length,
      totalCells,
      plantedDiscrepancies: groundTruth.length,
    },
  }
}
