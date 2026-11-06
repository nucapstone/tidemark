import type { Box }             from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Network }         from '../../../lib/shared/front/cycle/network.ts'
import { SETTLING }        from '../../../lib/shared/front/cycle/schemas.ts'
import { Framing, played } from '../../../lib/shared/reel/frames.ts'
import { REELING }         from '../../../lib/shared/reel/schemas.ts'
import * as markup         from '../../common/harness/markup.ts'

const BOX: Box = [0, 0, 24, 12]
const FRAMING  = new Framing(BOX[2], BOX[3], BOX[2])
const MOMENTS  = played(REELING.delay)

/**
 * The paper a frame `framing` lays on `box`, beside the box the frame takes.
 */
function paperOf(framing: Framing, box: Box): { box: Box, inset: (string | undefined)[] } {
  const laid     = framing.grounded('A swatch', ['<g/>'], box)
  const { node } = markup.elementsIn(laid.marks[0]!)[0]!
  return { box: laid.box, inset: ['height', 'width', 'x', 'y'].map(name => markup.attributeOf(node, name)) }
}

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
    const { label, marks } = FRAMING.grounded('A swatch', ['<g/>'], BOX)
    expect([label, marks.at(-1), paperOf(FRAMING, BOX)])
      .toStrictEqual(['A swatch', '<g/>', { box: BOX, inset: ['11', '23', '0.5', '0.5'] }])
  })
})

describe('the lap a reel plays', () => {
  it('plays the lap after the one the page opens on, the first that runs as every lap after it', () => {
    expect(new Set(MOMENTS.map(({ lap }) => lap))).toStrictEqual(new Set([2]))
  })

  it('steps on one frame at a time from the lap’s start to its close, never wrapping inside it', () => {
    const times = MOMENTS.map(({ time }) => time)
    expect([times[0]! < 0.1, times.at(-1)! > MOMENTS[0]!.network.length - 0.1,
      times.slice(1).every((time, index) => time > times[index]!)]).toStrictEqual([true, true, true])
  })

  it('plays the close as the settings it is given tune it', () => {
    const { rings } = SETTLING
    const network   = new Network()
    const once      = { ...SETTLING, rings: { ...rings, stagger: 0 } }
    const closing   = played(REELING.delay, network, once)
      .find(({ time }) => time > network.length - rings.leave / 2)!
    expect(closing.leaving(0.5)).toBe(closing.leaving(network.length - 1))
  })
})
