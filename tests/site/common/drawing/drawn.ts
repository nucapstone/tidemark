import { FIGURES }               from '../../../../docs/.vitepress/lib/config/figures.ts'
import { INSIDE, SCENES }        from '../../../../docs/.vitepress/lib/shared/data/drawings.ts'
import { standalone, themedCss } from '../../../../docs/.vitepress/lib/shared/drawing/sheet.ts'
import { heroStrip }             from '../../../../docs/.vitepress/lib/shared/front/strip/hero.ts'
import { coastChart }            from '../../../../docs/.vitepress/lib/shared/gauges/map/coast.ts'
import * as orbit                from '../../../../docs/.vitepress/lib/shared/orbit/orbit.ts'
import { JOINED, ROWS }          from '../../../../docs/.vitepress/lib/shared/tables/drawings.ts'
import { cycled }                from '../front/cycled.ts'
import { teamed }                from '../front/team.ts'
import { Sheet }                 from '../sheet/sheet.ts'

/**
 * One drawing a page embeds, beside the file `mise draw` commits for it.
 */
interface Committed {
  drawing : ReturnType<(typeof FIGURES)[string]['draw']>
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
 * tables join on and the thumbnail of each table, the team's badge and coins,
 * and the fresh clone's scenes and what each of its places holds.
 */
export const ON_PAGES: readonly string[] = [
  heroStrip(),
  ...cycled(),
  coastChart(),
  orbit.orbitPlate(['One'], 'An orbit'),
  orbit.pulse(0, 1),
  orbit.miss(),
  ...Object.values(JOINED),
  ...Object.values(ROWS),
  ...teamed(),
  ...Object.values(SCENES),
  ...Object.values(INSIDE)
]
/**
 * The drawings' sheet the site serves, read once for every suite that holds a
 * mark or a tone to it.
 */
export const THEMED = Sheet.read(await themedCss())
