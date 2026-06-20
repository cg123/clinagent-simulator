// registry.js — the set of ClinAgent skills the simulator can run.
// Add a skill by dropping a module that exports { meta, run } and listing it
// here. The App is skill-agnostic: it drives everything off meta + run().

import * as sk008 from './sk008/index.js'
import * as sk008esc from './sk008esc/index.js'
import * as sk005 from './sk005/index.js'

export const SKILLS = {
  [sk008.meta.id]: sk008,
  [sk008esc.meta.id]: sk008esc,
  [sk005.meta.id]: sk005,
}

// display order in the picker (SK-008 first = default)
export const SKILL_LIST = [sk008.meta, sk008esc.meta, sk005.meta]
export const DEFAULT_SKILL = sk008.meta.id

export function runSkill(skillId, opts) {
  const skill = SKILLS[skillId]
  if (!skill) throw new Error(`Unknown skill: ${skillId}`)
  return skill.run(opts)
}
