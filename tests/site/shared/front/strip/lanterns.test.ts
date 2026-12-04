import { range }                from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { of }                 from '../../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import * as recorder          from '../../../../../docs/.vitepress/lib/shared/drawing/recorder.ts'
import * as lanterns          from '../../../../../docs/.vitepress/lib/shared/front/strip/lanterns.ts'
import { CARVES, SEA, STRIP } from '../../../../../docs/.vitepress/lib/shared/front/strip/schemas.ts'
import { elementsIn, marked } from '../../../common/harness/markup.ts'

const AT    = lanterns.lanternsAt()
const REACH = Math.max(...lanterns.LOBES.map(({ across, x }) => Math.abs(x) + across))
const TIMES = range(0, SEA.sweep, 0.25)

const floated = (time: number): number[] =>
  [...lanterns.floatsAt(time, SEA)[0]!.matchAll(/-?[\d.]+/gu)].map(([number]) => Number(number))

describe('the lanterns', () => {
  it('stand clear of every place, its widest halo, and the gauge', () => {
    const places = recorder.passesAt()
    const clear  = STRIP.halo.from + STRIP.halo.grow
    const gaps   = AT.map((x, index) =>
      Math.min(...places.map(place => Math.abs(x - place))) - REACH * STRIP.lanterns.at[index]!.size)
    expect(Math.min(...gaps)).toBeGreaterThan(clear)
  })

  it('stand between the first place and the gauge, where the water runs', () => {
    expect(Math.min(...AT)).toBeGreaterThan(SEA.offset)
    expect(Math.max(...AT)).toBeLessThan(SEA.sensor)
  })

  it.each(CARVES)('carves the %s face as pumpkin under a stem and a face, each a path', carve => {
    const drawn = elementsIn(`<g>${lanterns.carved({ after: 0, carve, size: 20 }).join('')}</g>`)
    expect(drawn.slice(1).filter(({ node }) => node.tag !== 'path')).toStrictEqual([])
    expect([of('lantern'), of('lantern-stem'), of('lantern-face')].map(mark => marked(drawn, mark).length))
      .toStrictEqual([3, 1, 3])
  })

  it('floats on the water under its middle at every moment', () => {
    const { size } = STRIP.lanterns.at[0]!
    const rode     = TIMES.map(time => floated(time).slice(0, 2))
    const water    = TIMES.map(time => [AT[0]!, recorder.surfaceAt(AT[0]!, time) + STRIP.lanterns.sunk * size])
    expect(rode.flat().filter((value, index) => !(Math.abs(value - water.flat()[index]!) < 0.06))).toStrictEqual([])
  })

  it('leans the way the water slopes beneath it', () => {
    const x      = AT[0]!
    const sloped = TIMES
      .map(time => [recorder.surfaceAt(x + STRIP.sample, time) - recorder.surfaceAt(x - STRIP.sample, time), time])
      .filter(([slope]) => Math.abs(slope!) > 0.5)
    expect(sloped.length).toBeGreaterThan(0)
    expect(sloped.filter(([slope, time]) => Math.sign(floated(time!)[2]!) !== Math.sign(slope!))).toStrictEqual([])
  })
})
