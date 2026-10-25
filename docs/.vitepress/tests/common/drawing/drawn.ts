import { FIGURES }               from '../../../lib/config/figures.ts'
import type { Drawing }          from '../../../lib/shared/drawing/paint.ts'
import { standalone, themedCss } from '../../../lib/shared/drawing/sheet.ts'
import { Sheet }                 from '../sheet/sheet.ts'

/**
 * One drawing a page embeds, beside the file `mise draw` commits for it.
 */
interface Committed {
  drawing : Drawing
  file    : string
}

/**
 * Each drawing a page embeds under the name it is committed as, built once for
 * every suite that reads one.
 */
export const COMMITTED: Readonly<Record<string, Committed>> = Object.fromEntries(await Promise.all(
  Object.entries(FIGURES).map(async ([name, { cites, draw }]) => {
    const drawing = draw()
    return [name, { drawing, file: await standalone(drawing, cites) }] as const
  })
))
/**
 * The drawings' sheet the site serves, read once for every suite that holds a
 * mark or a tone to it.
 */
export const THEMED = Sheet.read(await themedCss())
