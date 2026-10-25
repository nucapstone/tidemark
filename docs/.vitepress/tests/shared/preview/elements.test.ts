import { describe, expect, it } from 'vitest'

import * as svg                                  from '../../../lib/shared/drawing/svg.ts'
import { FACES }                                 from '../../../lib/shared/identity/faces.ts'
import { PALETTE }                               from '../../../lib/shared/identity/palette.ts'
import * as elements                             from '../../../lib/shared/preview/elements.ts'
import { PREVIEW }                               from '../../../lib/shared/preview/schemas.ts'
import { KIT, type Laid, decoded, laid, worded } from '../../common/preview/preview.ts'

const LOGO = KIT.marks['docs/assets/logo.svg']

describe('mixing two colors', () => {
  it.each([
    { mixed: PALETTE.ground,  share: 0 },
    { mixed: PALETTE.toronto, share: 1 },
    { mixed: '#a1adce',       share: 0.5 }
  ])('takes $share of Toronto into Cararra as $mixed', ({ mixed, share }) => {
    expect(elements.mix(PALETTE.toronto, PALETTE.ground, share)).toBe(mixed)
  })

  it('fades a color by writing its alpha into the hex', () => {
    expect(elements.faded(PALETTE.toronto, 0.6)).toBe(`${PALETTE.toronto}99`)
  })
})

describe('a mark', () => {
  it('redraws its file in the colors a card gives each class, dropping the file’s own', () => {
    const drawn = elements.inked(LOGO, { m: PALETTE.cashmere })
    expect(drawn).toContain(`.m{fill:${PALETTE.cashmere}}`)
    expect(drawn).not.toContain(PALETTE.toronto)
    expect(drawn).toContain(`viewBox="${LOGO.viewBox}"`)
  })

  it('fills the monogram and its water in one hue, its glints taken 55 percent toward the card’s ink', () => {
    const { toronto } = PALETTE
    expect(elements.fillsIn(toronto)).toStrictEqual({ g: '#a9b4d1', h: toronto, m: toronto, r: toronto })
  })

  it('stands as an image as tall as its file is for the width it is set at', () => {
    const image = elements.mark(LOGO, { m: PALETTE.cashmere }, 150) as Laid
    expect([image.props.width, image.props.height]).toStrictEqual([150, 150 * LOGO.down / LOGO.across])
    expect(decoded(image)).toBe(elements.inked(LOGO, { m: PALETTE.cashmere }))
  })
})

describe('a card', () => {
  const card            = elements.card([svg.circle([10, 10], 4)], PALETTE.dark, elements.box({}, 'Words'))
  const [root, drawing] = laid(card)

  it('stands the size every preview takes, on its own ground', () => {
    expect(root!.props.style)
      .toMatchObject({ background: PALETTE.dark, height: PREVIEW.height, width: PREVIEW.width })
  })

  it('lays its drawing over the whole of it beneath whatever it sets on top', () => {
    expect(drawing!.props.style).toMatchObject({ left: 0, position: 'absolute', top: 0 })
    expect(decoded(drawing!)).toContain(svg.circle([10, 10], 4))
    expect(worded(card)).toStrictEqual(['Words'])
  })

  it('sets its mono words in the face the site sets its numerals in', () => {
    const [words] = laid(elements.mono('EDITION', PALETTE.cashmere, 18, 0.3))
    expect(words!.props.style)
      .toMatchObject({ fontFamily: FACES.numerals.family, fontSize: 18, letterSpacing: 18 * 0.3 })
  })
})
