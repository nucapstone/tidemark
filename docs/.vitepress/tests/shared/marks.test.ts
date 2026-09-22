import { describe, expect, it } from 'vitest'

import { FIGURES }                    from '../../lib/config/figures.ts'
import { coastChart }                 from '../../lib/shared/coast.ts'
import { heroStrip }                  from '../../lib/shared/hero.ts'
import { key, standalone, themedCss } from '../../lib/shared/paint.ts'
import { READINGS }                   from '../../theme/components/strip-key.ts'
import { classesIn }                  from '../common/sheet.ts'

/**
 * The two classes the sheet names that hold its tokens rather than painting a mark, since
 * `.dark .tr` is where every custom property is set and neither half of it is a mark.
 */
const TOKENED = new Set(['dark', 'tr'])

/** Every mark the sheet declares, read from the selectors of the rules it writes. */
const declared = (): Set<string> =>
  new Set([...classesIn(themedCss())].filter(name => !TOKENED.has(name)))

/**
 * Every mark anything on the site actually draws, which is each committed figure
 * on its own paper, the strip beneath the splash, the chart of the network, and
 * each swatch the strip's key sets beside its words.
 */
const carried = (): Set<string> => {
  const drawn = [
    ...Object.values(FIGURES).map(draw => standalone(draw())),
    standalone(heroStrip()),
    coastChart(),
    ...READINGS.map(reading => key(reading.mark))
  ].join('')
  return new Set([...drawn.matchAll(/class="([^"]+)"/gu)]
    .flatMap(([, names]) => names!.split(/\s+/u))
    .filter(name => name.startsWith('tr-')))
}

describe('the marks the sheet declares', () => {
  // `recorderCss` writes one rule per declared mark, so asserting that the sheet names
  // them all can never fail. What can fail is whether anything draws one, which is how a
  // mark outlives the drawing it was written for and sits in the record unnoticed.
  it('declares no mark that nothing on the site draws', () => {
    const drawn = carried()
    expect([...declared()].filter(mark => !drawn.has(mark)).toSorted()).toStrictEqual([])
  })

  // The other direction catches a mark a drawing spells by hand rather than through `of`,
  // which the sheet then never paints and a reader sees unstyled. A structural class is
  // exempt, since the sheet reaches those through a child or an attribute rather than alone.
  it('paints every mark the drawings carry, so none reaches a page unstyled', () => {
    const names = declared()
    expect([...carried()].filter(mark => !names.has(mark)).toSorted()).toStrictEqual([])
  })
})
