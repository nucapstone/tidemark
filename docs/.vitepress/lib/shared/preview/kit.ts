import fs   from 'node:fs'
import path from 'node:path'

import type { Font as Loaded } from 'satori'

import * as svg                            from '../drawing/svg.ts'
import { FACES, type Kind }                from '../identity/faces.ts'
import { EMBLEMS, type EmblemPath }        from '../identity/palette.ts'
import { type ProjectFacts, projectFacts } from '../site/manifest.ts'
import { fontsDir, repoRoot }              from '../site/paths.ts'
import { Typeface }                        from './type.ts'

/**
 * The drawing `docs:render` writes of the monogram on its horizon above the
 * streaks its light breaks into, which the section cards set in their own night.
 */
const RISEN = 'docs/.vitepress/lib/rendered/risen.svg'

/**
 * Everything a preview card is drawn from beyond the page it previews, meaning
 * each face the site sets, what each mark's file draws, the monogram risen on
 * its horizon, and what the manifest states, such as the host the site is
 * served from and the version the package declares.
 */
export class Kit {
  readonly faces : Readonly<Record<Kind, Typeface>>
  readonly facts : ProjectFacts
  readonly marks : Readonly<Record<EmblemPath, svg.Drawn>>
  readonly risen : svg.Drawn

  constructor(
    faces : Readonly<Record<Kind, Typeface>>,
    marks : Readonly<Record<EmblemPath, svg.Drawn>>,
    risen : svg.Drawn,
    facts : ProjectFacts
  ) {
    this.faces = faces
    this.facts = facts
    this.marks = marks
    this.risen = risen
  }

  /**
   * Reads each face from the file the package ships it as, what each mark's
   * file draws under the path the palette files it by, the monogram risen on
   * its horizon, and what `pyproject.toml` states.
   *
   * Args:
   *   metaUrl: Where the caller sits, from which the repository is found.
   */
  static read(metaUrl: string): Kit {
    const root  = repoRoot(metaUrl)
    const fonts = fontsDir(metaUrl)
    const drawn = (file: string): svg.Drawn => svg.drawnIn(fs.readFileSync(path.join(root, file), 'utf8'))
    const faces = Object.fromEntries(Object.entries(FACES).map(([kind, face]) =>
      [kind, Typeface.read(face, fonts)])) as Record<Kind, Typeface>
    const marks = Object.fromEntries(Object.keys(EMBLEMS).map(file => [file, drawn(file)])) as
      Record<EmblemPath, svg.Drawn>
    return new Kit(faces, marks, drawn(RISEN), projectFacts(metaUrl))
  }

  /**
   * Every face as satori takes it.
   */
  get fonts(): Loaded[] {
    return Object.values(this.faces).map(face => face.loaded)
  }
}
