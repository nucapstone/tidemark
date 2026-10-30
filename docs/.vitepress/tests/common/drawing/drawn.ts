import { FIGURES }               from '../../../lib/config/figures.ts'
import type { Drawing }          from '../../../lib/shared/drawing/paint.ts'
import { standalone, themedCss } from '../../../lib/shared/drawing/sheet.ts'
import { heroStrip }             from '../../../lib/shared/front/strip/hero.ts'
import { coastChart }            from '../../../lib/shared/gauges/map/coast.ts'
import * as orbit                from '../../../lib/shared/orbit/orbit.ts'
import { JOINED }                from '../../../lib/shared/tables/drawings.ts'
import { cycled }                from '../front/cycle.ts'
import { teamed }                from '../front/team.ts'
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
 * Every drawing a page sets beyond the committed figures, meaning the strip
 * beneath the splash, the network's cycle as a pass flies with the keyboard's
 * focus holding a place beside its key, the chart of the network, the orbit the missing page
 * sets with a reading's ring and a lap's miss, the mark of each column the
 * tables join on, and the team's badge and coins.
 */
export const ON_PAGES: readonly string[] = [
  heroStrip(),
  ...cycled(),
  coastChart(),
  orbit.orbitPlate(['One'], 'An orbit'),
  orbit.pulse(0, 1),
  orbit.miss(),
  ...Object.values(JOINED),
  ...teamed()
]
/**
 * The drawings' sheet the site serves, read once for every suite that holds a
 * mark or a tone to it.
 */
export const THEMED = Sheet.read(await themedCss())
