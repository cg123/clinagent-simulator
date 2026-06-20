# ClinAgent Simulator — Human vs ClinAgent (multi-skill)

A side-by-side simulator of skills from **ClinAgent** (Jaime Yan, *"ClinAgent: A
Five-Layer Architecture for Autonomous Clinical Trial Statistical Programming,"*
medRxiv, Jan 2026 — [preprint](https://www.medrxiv.org/content/10.64898/2026.01.09.26343542v1),
[GitHub](https://github.com/yanmingyu92/ClinAgent)).

A skill picker switches between:

- **SK-008: RTF Quality Control** *(default)* — independent QC of a production TLF
  package (12 tables, ~1,240 reported cells) against the validated reference,
  catching value errors, wrong denominators, transposed columns, missing rows,
  a p-value that crosses 0.05, wrong populations, and footnote/format diffs.
- **SK-005: SAS Log Review** — catching every actionable message (ERRORs,
  WARNINGs, dangerous NOTEs) in a long SAS batch log before a "clean log" is
  certified.

## The race — and a *fair* human

A skilled human programmer and ClinAgent review the **same** artifact. The human
model is deliberately a strong professional, not a strawman:

- In **SK-008**, a senior QC programmer catches ~80% of discrepancies and nearly
  every CRITICAL one. Their realistic losses are the genuinely subtle items (a
  sub-threshold rounding, a digit-transposed count deep in a 120-row AE table, a
  p-value quietly crossing significance) — plus the ~30 minutes it takes to work
  through ~1,240 cells by hand.
- ClinAgent diffs every cell + metadata field exactly: **100% recall, no false
  flags, under a second.** The win comes from *exhaustiveness at scale and speed*,
  not human incompetence.

A live scoreboard tracks items caught, recall, **critical items missed**, false
flags, precision, and review time.

## Auditability — the QC Document view

Two views, switchable by tabs (and openable in a **separate browser tab**):

- **Race** — the side-by-side simulation.
- **QC Document** — the *entire artifact under QC*, rendered in full. For SK-008
  that's all 12 TLF tables (every row and cell); for SK-005 the complete SAS log.
  Every planted item is **highlighted in place**, shows its **validated-reference
  value** next to the production value, and carries an **audit mark** for who
  caught it (🤖 ClinAgent ✓ / 🧑‍💻 human ✓ or ✗ missed). Filter to *Discrepancies
  only* or *Missed by human*.

Click any finding (or missed item) in the Race view to **jump to its exact
location** in the document. "Open QC document in new tab ↗" opens the full
document as a standalone, reproducible page (`#/qc?skill=…&seed=…`) so you can
review the whole thing alongside the race.

## Data

Synthetic CDISC Pilot01-style artifacts for a Phase 2 cardiovascular study, with a
known set of planted items so the scoreboard is exact and verifiable:

- SK-008 → `src/skills/sk008/generateTLF.js` (TLF package + planted discrepancies)
- SK-005 → `src/engine/syntheticLog.js` (ADaM build log + planted issues)

Both are pluggable; real CDISC Pilot01 artifacts (RTF outputs / SAS logs) can be
swapped in behind the same normalized `{ groundTruth, ... }` shape with no UI or
reviewer changes.

## Run

```bash
npm install
npm run dev      # opens http://localhost:5180
```

## Architecture

The App is skill-agnostic: each skill is a module exporting `{ meta, run }` and is
registered in `src/skills/registry.js`. `run()` returns a normalized result the UI
plays back identically for any skill.

```
src/skills/
  registry.js          list of skills + runSkill()
  sk008/               RTF QC: generateTLF.js (TLF + planted discrepancies),
                       reviewers.js (strong human QC model + agent differ), index.js
  sk005/               SAS Log Review skill (wraps the engine below)
src/engine/
  severities.js        shared severity styling + critical sets
  scoring.js           recall / precision / critical-missed / time (skill-agnostic)
  issueRules.js        SK-005 domain knowledge: detection patterns + severity + impact
  syntheticLog.js      deterministic CDISC Pilot01-style log generator
  clinAgentReviewer.js / humanReviewer.js   SK-005 reviewers
src/components/        ReviewerPanel, Scoreboard, Badge
src/App.jsx            skill picker + side-by-side race + playback clock
```
