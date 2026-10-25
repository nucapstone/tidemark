import { describe, expect, it } from 'vitest'

import touch from '../../../../assets/touch.svg?raw'

import * as preview    from '../../../lib/shared/preview/preview.ts'
import { PREVIEW }     from '../../../lib/shared/preview/schemas.ts'
import { SITE_TITLE }  from '../../../lib/shared/site/constants.ts'
import { KIT, SECOND } from '../../common/preview/preview.ts'

const BASE    = new preview.Previewed(SITE_TITLE)
const SECTION = new preview.Previewed('The Gauge Series', SECOND)

/**
 * How wide and how tall a PNG declares itself in its header.
 */
const sized = (png: Buffer): number[] => [png.readUInt32BE(16), png.readUInt32BE(20)]

describe('a preview card', () => {
  it.each([BASE, SECTION])('lays $title out as an SVG the size of every card', async shown => {
    expect(await shown.drawn(KIT))
      .toMatch(new RegExp(`^<svg width="${PREVIEW.width}" height="${PREVIEW.height}"`, 'u'))
  })

  it('rasterizes a card to a PNG the size of its SVG', async () => {
    const png = await preview.rasterized(await SECTION.drawn(KIT))
    expect(sized(png)).toStrictEqual([PREVIEW.width, PREVIEW.height])
    expect(sized(png)).toStrictEqual([1200, 630])
  })

  it.each([
    { says: [SITE_TITLE, 'wordmark', KIT.facts.host, KIT.facts.version], shown: BASE },
    {
      says  : ['The Gauge Series', `${SECOND.label} section`, `section 2 of ${SECOND.total}`, KIT.facts.host, KIT.facts.version],
      shown : SECTION
    }
  ])('describes what $shown.title’s card shows', ({ says, shown }) => {
    const described = shown.described(KIT)
    expect(says.filter(words => !described.includes(words))).toStrictEqual([])
  })
})

describe('the touch icon', () => {
  it('is a square the size the preview sets, at least the 108 pixels a side TN3156 sets', async () => {
    expect(sized(await preview.touchIcon(KIT))).toStrictEqual([PREVIEW.icon, PREVIEW.icon])
    expect(PREVIEW.icon).toBeGreaterThanOrEqual(108)
  })

  it('draws touch.svg in the colors its own sheet gives it', async () => {
    const drawn = await preview.rasterized(touch, { fitTo: { mode: 'width', value: PREVIEW.icon } })
    expect((await preview.touchIcon(KIT)).equals(drawn)).toBe(true)
  })
})
