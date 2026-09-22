import { describe, expect, it } from 'vitest'

import { FIGURES }                    from '../../lib/config/figures.ts'
import { coastChart }                 from '../../lib/shared/coast.ts'
import { heroStrip }                  from '../../lib/shared/hero.ts'
import { swath }                      from '../../lib/shared/marks.ts'
import { key, standalone, themedCss } from '../../lib/shared/paint.ts'
import { BEAM }                       from '../../lib/shared/schemas.ts'
import { READINGS }                   from '../../theme/components/strip-key.ts'
import { marksIn }                    from '../common/markup.ts'
import { classesIn }                  from '../common/sheet.ts'

const water = (): number => 300
/**
 * The two classes the sheet names that hold its tokens rather than painting a mark, since
 * `.dark .tr` is where every custom property is set and neither half of it is a mark.
 */
const TOKENED = new Set(['dark', 'tr'])

const declared = (): Set<string> =>
  new Set([...classesIn(themedCss())].filter(name => !TOKENED.has(name)))

/**
 * Every mark anything on the site actually draws, which is each committed figure
 * on its own paper, the strip beneath the splash, the chart of the network, and
 * each swatch the strip's key sets beside its words.
 */
const carried = (): Set<string> => new Set([
  ...Object.values(FIGURES).map(draw => standalone(draw())),
  standalone(heroStrip()),
  coastChart(),
  ...READINGS.map(reading => key(reading.mark))
].flatMap(drawn => Array.from(marksIn(drawn))).filter(name => name.startsWith('tr-')))

describe('the marks the sheet declares', () => {
  // `recorderCss` writes one rule per declared mark, so asserting that the sheet names
  // them all can never fail. What can fail is whether anything draws one, which is how a
  // mark outlives the drawing it was written for and sits in the record unnoticed.
  it('declares no mark that nothing on the site draws', () => {
    const drawn = carried()
    expect([...declared()].filter(mark => !drawn.has(mark)).toSorted()).toStrictEqual([])
  })

  it('paints every mark the drawings carry, so none reaches a page unstyled', () => {
    const names = declared()
    expect([...carried()].filter(mark => !names.has(mark)).toSorted()).toStrictEqual([])
  })
})

describe('the beam', () => {

  it('opens a pair of swaths with the gap at nadir between them', () => {
    const wedges = swath([500, 60], water, { nadir: 40, reach: 120 })
    expect(wedges.filter(mark => mark.includes('tr-swath'))).toHaveLength(2)
    expect(wedges.filter(mark => mark.includes('tr-footprint'))).toHaveLength(2)
  })

  // Nothing cuts a swath short out at sea, whereas a shore cuts the near one.
  it('reaches its full span where nothing stands in the way, and stops at a shore where one does', () => {
    const full = swath([500, 60], water, { nadir: 40, reach: 120 })
    const cut  = swath([500, 60], water, { nadir: 40, reach: 120 }, 600)
    expect(full.at(-1)).toContain('660')
    expect(cut.at(-1)).toContain('600')
  })

  it('leaves the craft from the same drop below it wherever it is drawn', () => {
    const [high, low] = [swath([500, 60], water, BEAM), swath([500, 160], water, BEAM)]
    expect(high[1]).toContain('76')
    expect(low[1]).toContain('176')
  })
})
