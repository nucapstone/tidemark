import { describe, expect, it } from 'vitest'

import { PALETTE } from '../../../lib/shared/palette.ts'
import { Night }   from '../../../lib/shared/preview/night.ts'
import { PREVIEW } from '../../../lib/shared/preview/schemas.ts'
import * as markup from '../../common/markup.ts'

const SPEC  = PREVIEW.halo
const HUE   = PALETTE.cashmere
const NIGHT = new Night(HUE, [600, 460])

const elements = (drawn: string, tag: string): markup.Held[] =>
  markup.elementsIn(drawn).filter(({ node }) => node.tag === tag)

/**
 * Whether `point` stands inside `box`.
 */
const inside = ([left, top, across, down]: readonly number[]) => ([x, y]: readonly number[]): boolean =>
  x! > left! && x! < left! + across! && y! > top! && y! < top! + down!

describe('the stars', () => {
  const stars = elements(NIGHT.stars, 'circle').map(({ node }) => markup.placed(node, 'cx', 'cy'))

  it('scatter as many as the spec counts', () => {
    expect(stars).toHaveLength(SPEC.stars.count)
  })

  it.each(SPEC.clear.map(box => [box]))('keep out of the box at %o, where the title and the halo stand',
    box => {
      expect(stars.filter(inside(box))).toStrictEqual([])
    })

  it('fall where their seed puts them, every time the card is drawn, and elsewhere for another seed', () => {
    const reseeded = { ...SPEC, stars: { ...SPEC.stars, seed: SPEC.stars.seed + 1 } }
    expect(NIGHT.stars).toBe(NIGHT.stars)
    expect(new Night(HUE, [600, 460], reseeded).stars).not.toBe(NIGHT.stars)
  })
})

describe('the light’s reflection', () => {
  const streaks = elements(NIGHT.shimmer, 'rect')

  it('breaks into streaks lying wholly beneath the horizon', () => {
    expect(streaks.filter(({ node }) => markup.placed(node, 'y')[0]! < SPEC.horizon)).toStrictEqual([])
  })

  it('falls where its seed puts it, every time the card is drawn', () => {
    expect(NIGHT.shimmer).toBe(NIGHT.shimmer)
  })
})

describe('the ring’s echo', () => {
  it('slices the water no deeper than the echo reaches', () => {
    const slices = elements(NIGHT.echo, 'rect')
      .map(({ node }) => markup.placed(node, 'y')[0]!)
    expect(Math.min(...slices)).toBeGreaterThan(SPEC.horizon)
    expect(Math.max(...slices)).toBeLessThan(SPEC.horizon + SPEC.echo.depth)
  })
})

describe('the night', () => {
  const drawn  = markup.elementsIn(NIGHT.sky)
  const tagged = (tag: string) => drawn.filter(({ node }) => node.tag === tag)

  it('draws its horizon in the section’s color where the night sets it', () => {
    const [horizon] = tagged('path')
    expect(markup.attributeOf(horizon!.node, 'stroke')).toBe(HUE)
    expect(markup.numbersOf(markup.attributeOf(horizon!.node, 'd'))[1]).toBe(SPEC.horizon)
  })

  it('glows in the section’s color round the middle of the horizon', () => {
    const [glow] = tagged('radialGradient')
    const stops  = tagged('stop').filter(({ above }) => above.includes(glow!.node))
    expect(markup.placed(glow!.node, 'cx', 'cy', 'r'))
      .toStrictEqual([PREVIEW.width / 2, SPEC.horizon, SPEC.glow.radius])
    expect(stops.map(({ node }) => markup.attributeOf(node, 'stop-color'))).toStrictEqual([HUE, HUE, HUE])
  })
})
