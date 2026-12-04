import { describe, expect, it } from 'vitest'

import { PALETTE }                             from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { baseCard }                            from '../../../../docs/.vitepress/lib/shared/preview/chart.ts'
import { fillsIn }                             from '../../../../docs/.vitepress/lib/shared/preview/elements.ts'
import { Plot }                                from '../../../../docs/.vitepress/lib/shared/preview/plot.ts'
import { PREVIEW, TONES }                      from '../../../../docs/.vitepress/lib/shared/preview/schemas.ts'
import title                                   from '../../../../docs/.vitepress/lib/rendered/title.json' with { type: 'json' }
import { TAGLINE }                             from '../../../../docs/.vitepress/lib/shared/site/constants.ts'
import { KIT, decoded, laid, setting, worded } from '../../common/preview/preview.ts'

const SPEC  = PREVIEW.chart
const CARD  = baseCard(KIT)
const LAID  = [...laid(CARD)]
const SCALE = SPEC.ink / title.ink.wide
/**
 * The image setting the wordmark, which paints its wave in the class `w`.
 */
const WORDMARK = LAID.find(element => element.props.src && decoded(element).includes('class="w"'))!

describe('the base card', () => {
  it('lays the chart’s water, its gauges, and its graticule beneath the lettering', () => {
    const plot = new Plot(SPEC)
    expect(decoded(LAID[1]!)).toContain(plot.water)
    expect(decoded(LAID[1]!)).toContain(plot.crosses.join(''))
  })

  it('sets the title in the card’s own tones, its monogram and the water beneath it pale and its glints toward the ink', () => {
    const { ink, pale } = TONES
    expect(decoded(WORDMARK))
      .toContain(`.g{fill:${fillsIn(pale).g}}.h{fill:${pale}}.m{fill:${pale}}.r{fill:${pale}}.w{fill:${ink}}`)
  })

  it('grounds the card in the land’s color', () => {
    expect(LAID[0]!.props.style).toMatchObject({ background: PALETTE['dark-sink'] })
  })

  it('stands the wordmark by the ink the title file is measured to carry', () => {
    expect(WORDMARK.props.style).toMatchObject({
      left : SPEC.wordmark[0] - title.ink.x0 * SCALE,
      top  : SPEC.wordmark[1] - title.ink.y0 * SCALE
    })
  })

  it('letters the tagline the site declares beneath the streaks under the wordmark, in the body face', () => {
    const under = SPEC.wordmark[1] + (title.view[1]! - title.ink.y0) * SCALE + SPEC.tagline.under
    expect(setting(CARD, TAGLINE).props.style)
      .toMatchObject({ fontFamily: KIT.faces.text.family, top: under })
  })

  it('boxes the edition and labels the neatline’s degrees over the chart', () => {
    expect(worded(CARD)).toStrictEqual(expect.arrayContaining(['EDITION', KIT.facts.version, KIT.facts.host]))
    expect(worded(CARD).filter(words => words.endsWith('°N')).length).toBeGreaterThan(0)
  })
})
