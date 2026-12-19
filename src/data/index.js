/* The roadmap. Each module lists its lessons; a "ready" module has full lesson
   bodies and challenges, an "outline" module lists titles and challenge ideas
   so the whole path is visible from day one. Modules are written deepest-first:
   the early ones are complete, the later ones fill in over time. */

import { m01 } from './modules/m01-linux.js'
import { m02 } from './modules/m02-recon.js'
import { m03 } from './modules/m03-web.js'
import { m04 } from './modules/m04-backend.js'
import { m05 } from './modules/m05-authn.js'
import { outlineModules } from './modules/outline.js'

export const modules = [m01, m02, m03, m04, m05, ...outlineModules]

export function allChallenges() {
  return modules.flatMap((m) => m.lessons.filter((l) => l.challenge).map((l) => ({ m, l })))
}
