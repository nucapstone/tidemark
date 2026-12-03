import { describe, expect, it } from 'vitest'

import * as seals   from '../../../../docs/.vitepress/lib/shared/data/seal.ts'
import { credited } from '../../common/front/front.ts'

/**
 * A paint setting no attribute on any part, so a seal's markup holds only its
 * shapes.
 */
const BARE: seals.Paint = {
  core    : {},
  edge    : {},
  hair    : {},
  land    : {},
  line    : {},
  rim     : {},
  solid   : {},
  surface : {}
}

/**
 * The angle the middle of a line's last letter takes, from the top for the
 * line over it and from the foot for the line along it.
 */
const last = ({ first, step, text }: seals.Arc): number => first + (text.length - 1) * step

describe.each(credited.seals.map(source => [source.key, source] as const))('the seal of %s', (_, source) => {
  const [over, under] = seals.arcs(source)

  it('centers each line of its rim on the top or the foot, both at one spacing', () => {
    expect([over.first + last(over), under.first + last(under), over.step]).toStrictEqual([
      expect.closeTo(0, 9), expect.closeTo(0, 9), under.step
    ])
  })

  it('sets the line along the foot a capital’s height farther out than the line over the top', () => {
    expect(under.radius - over.radius).toBeCloseTo(seals.RIM.letters.size * seals.RIM.letters.cap, 9)
  })

  it('stands a dot in each gap, mirrored across the middle', () => {
    const [[leftX, leftY], [rightX, rightY]] = seals.dots([over, under])
    expect([leftX + rightX, leftY - rightY]).toStrictEqual([0, 0])
  })

  it('draws a picture of its data at the middle', () => {
    expect(seals.seal(source, 'a', BARE, () => '').match(/<path /gu)?.length).toBeGreaterThan(0)
  })
})

it('draws only its rings for a source with no drawing of its own', () => {
  expect(seals.seal({ ...credited.seals[0]!, key: 'none' }, 'a', BARE, () => '').match(/<path /gu)).toBeNull()
})
