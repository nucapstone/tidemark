import { el }                   from '@tidemark/kit/drawing'
import { wcagContrast }         from 'culori'
import { describe, expect, it } from 'vitest'

import * as drawings               from '../../../../docs/.vitepress/lib/shared/drawing/drawings.ts'
import * as paint                  from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { rasterSheet }             from '../../../../docs/.vitepress/lib/shared/drawing/sheet.ts'
import { blended }                 from '../../../../docs/.vitepress/lib/shared/identity/color.ts'
import * as palette                from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { leastOnSheer }            from '../../common/front/sheer.ts'
import { attributeOf, elementsIn } from '../../common/harness/markup.ts'

const SEEN       = ['accent', 'deep', 'faint', 'ink', 'pulse', 'sand', 'solve', 'stand', 'trace'] as const
const SEEN_UNDER = palette.SCHEMES.flatMap(scheme => SEEN.map(slot => ({ scheme, slot })))

const painted = (slot: paint.Slot, scheme: palette.Scheme): string =>
  palette.shadeOf(paint.PAINTS[scheme][slot], scheme)

describe('an opacity a mark writes', () => {
  it.each([
    { given: 'a share on a step',                shown: 0.4,   places: undefined, written: 'var(--tm-opacity-40)' },
    { given: 'a share rounding onto a step',     shown: 0.932, places: 1,         written: 'var(--tm-opacity-90)' },
    { given: 'a share between steps',            shown: 0.93,  places: undefined, written: '0.93' },
    { given: 'nothing',                          shown: 0,     places: undefined, written: 'var(--tm-opacity-0)' },
    { given: 'all of it',                        shown: 1,     places: undefined, written: 'var(--tm-opacity-100)' }
  ])('writes $written for $given', ({ shown, places, written }) => {
    expect(paint.opacityOf(shown, places)).toBe(written)
  })
})

describe('the slots', () => {
  it.for(palette.SCHEMES)('paints every slot from a color the palette declares in the %s scheme', scheme => {
    expect(paint.SLOTS.filter(slot => !/^#[0-9a-f]{6}$/u.test(painted(slot, scheme)))).toStrictEqual([])
  })

  it.each(SEEN_UNDER)(
    'holds $slot at the non-text ratio on $scheme',
    ({ scheme, slot }) => {
      expect(wcagContrast(painted(slot, scheme), painted('ground', scheme)))
        .toBeGreaterThanOrEqual(palette.CONTRASTS.mark)
    }
  )

  // Each widget on the front page sets its marks on the sheer surface, over any line of water beneath.
  it.each(SEEN_UNDER)(
    'holds $slot at the non-text ratio on the sheer surface under $scheme',
    ({ scheme, slot }) => {
      expect(leastOnSheer(painted(slot, scheme), scheme)).toBeGreaterThanOrEqual(palette.CONTRASTS.mark)
    }
  )
})

describe('the mixes', () => {
  const land: paint.Drawing = {
    box   : [0, 0, 1, 1],
    label : '',
    marks : [el('rect', { class: paint.of('terrain-land') })]
  }

  it('writes each mix as the hex it comes to, since resvg reads no mixed color', async () => {
    const { color, into, share } = paint.MIXES.land.dark
    const { PALETTE }            = palette
    expect(await rasterSheet([land], 'dark')).toContain(blended(PALETTE[color], PALETTE[into], share))
  })
})

describe('embedded', () => {
  const drawing = drawings.measurementChain()

  it.each([
    { given: 'a stretch of water', heard: 'a stretch of water' },
    { given: '',                   heard: drawing.label        }
  ])('names the drawing $heard where the page gives $given', ({ given, heard }) => {
    expect(attributeOf(elementsIn(paint.embedded(drawing, given))[0]!.node, 'aria-label')).toBe(heard)
  })
})
