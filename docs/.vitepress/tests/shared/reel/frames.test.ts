import type { Box }              from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Framing, turns } from '../../../lib/shared/reel/frames.ts'
import * as markup        from '../../common/harness/markup.ts'

const BOX: Box = [0, 0, 24, 12]
const FRAMING  = new Framing(BOX[2], BOX[3], BOX[2])

/**
 * The paper a frame `framing` lays on `box`, or on its own box where none is
 * given, beside the box the frame takes.
 */
function paperOf(framing: Framing, box?: Box): { box: Box, inset: (string | undefined)[] } {
  const laid     = framing.grounded('A swatch', ['<g/>'], box)
  const { node } = markup.elementsIn(laid.marks[0]!)[0]!
  return { box: laid.box, inset: ['height', 'width', 'x', 'y'].map(name => markup.attributeOf(node, name)) }
}

describe('the frames of one loop', () => {
  it.each([
    { delay: 250, period: 1, stands: [0, 0.25, 0.5, 0.75] },
    { delay: 40, period: 0.1, stands: [0, 0.4, 0.8] }
  ])('stands $period s of loop at $stands every $delay ms', ({ delay, period, stands }) => {
    expect(turns(period, delay)).toStrictEqual(stands)
  })
})

describe('a framing', () => {
  it.each([
    { across: 400, box: [0, 0, 800, 600], down: 300, scale: 2, width: 800 },
    { across: 3, box: [0, 0, 800, 267], down: 1, scale: 800 / 3, width: 800 }
  ])('fills $width pixels across with a drawing $across by $down, whole pixels down', framed => {
    const framing = new Framing(framed.across, framed.down, framed.width)
    expect([framing.box, framing.scale]).toStrictEqual([framed.box, framed.scale])
  })

  it('draws marks at its scale', () => {
    expect(new Framing(400, 300, 800).scaled(['<g/>'])).toBe('<g transform="scale(2)"><g/></g>')
  })

  it('lays each frame on a sheet of paper inset half a pixel, under every mark it carries', () => {
    const { label, marks } = FRAMING.grounded('A swatch', ['<g/>'])
    expect([label, marks.at(-1), paperOf(FRAMING)])
      .toStrictEqual(['A swatch', '<g/>', { box: BOX, inset: ['11', '23', '0.5', '0.5'] }])
  })

  it('lays a frame on the box it is given in place of its own, as a plate drawn over a ruler takes', () => {
    expect(paperOf(FRAMING, [0, 0, 24, 40]))
      .toStrictEqual({ box: [0, 0, 24, 40], inset: ['39', '23', '0.5', '0.5'] })
  })
})
