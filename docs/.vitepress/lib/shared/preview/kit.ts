import fs   from 'node:fs'
import path from 'node:path'

import type { Font as Loaded } from 'satori'

import { FACES, type Kind }                from '../identity/faces.ts'
import { EMBLEMS, type EmblemPath }        from '../palette.ts'
import { type ProjectFacts, projectFacts } from '../site/manifest.ts'
import { fontsDir, repoRoot }              from '../site/paths.ts'
import * as svg                            from '../svg.ts'
import { Typeface }                        from './type.ts'

/**
 * Everything a preview card is drawn from beyond the page it previews, meaning
 * each face the site sets, what each mark's file draws, and what the manifest
 * states, such as the host the site is served from and the version the package
 * declares.
 */
export class Kit {
  readonly faces : Readonly<Record<Kind, Typeface>>
  readonly facts : ProjectFacts
  readonly marks : Readonly<Record<EmblemPath, svg.Drawn>>

  constructor(
    faces : Readonly<Record<Kind, Typeface>>,
    marks : Readonly<Record<EmblemPath, svg.Drawn>>,
    facts : ProjectFacts
  ) {
    this.faces = faces
    this.facts = facts
    this.marks = marks
  }

  /**
   * Reads each face from the file the package ships it as, what each mark's
   * file draws under the path the palette files it by, and what
   * `pyproject.toml` states.
   *
   * Args:
   *   metaUrl: Where the caller sits, from which the repository is found.
   */
  static read(metaUrl: string): Kit {
    const root  = repoRoot(metaUrl)
    const fonts = fontsDir(metaUrl)
    const faces = Object.fromEntries(Object.entries(FACES).map(([kind, face]) =>
      [kind, Typeface.read(face, fonts)])) as Record<Kind, Typeface>
    const marks = Object.fromEntries(Object.keys(EMBLEMS).map(file =>
      [file, svg.drawnIn(fs.readFileSync(path.join(root, file), 'utf8'))])) as Record<EmblemPath, svg.Drawn>
    return new Kit(faces, marks, projectFacts(metaUrl))
  }

  /**
   * Every face as satori takes it.
   */
  get fonts(): Loaded[] {
    return Object.values(this.faces).map(face => face.loaded)
  }
}
