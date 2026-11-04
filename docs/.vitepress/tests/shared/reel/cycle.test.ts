import { describe, expect, it } from 'vitest'

import { CRAFT }             from '../../../lib/shared/front/aloft/aloft.ts'
import { SOUNDINGS }         from '../../../lib/shared/front/aloft/terrain.ts'
import { Cycle }             from '../../../lib/shared/front/cycle/cycle.ts'
import { Network }           from '../../../lib/shared/front/cycle/network.ts'
import { Said }              from '../../../lib/shared/front/cycle/said.ts'
import { PALETTE }           from '../../../lib/shared/identity/palette.ts'
import { readout }           from '../../../lib/shared/reel/cycle.ts'
import * as markup           from '../../common/harness/markup.ts'
import { framesOf, sheetOf } from '../../common/reel/frames.ts'

/**
 * The words `marks` sets, in the order it sets them.
 */
function words(marks: string): string[] {
  const held = markup.elementsIn(marks)
  return markup.wordsIn(held, held[0]!.node, 'text')
}

describe('the readout beside the plate', () => {
  const cycle = new Cycle(new Network(), 8)

  it('says the pass flying, its way and day, and the rings settled so far, as the card does', () => {
    const { day, number, tally, way } = Said.moving(cycle).words
    expect(words(readout(cycle, 'end', [0, 0])))
      .toStrictEqual([number, `${way} · ${day}`, `${tally.value}${tally.of}`])
  })

  it('says another count in place of the rings where one is given', () => {
    expect(words(readout(cycle, 'start', [0, 0], '3 / 9 passes')).at(-1)).toBe('3 / 9 passes')
  })
})

describe('the two takes of the cycle', () => {
  it('draws the fan’s ruler beneath the plate, which the rings alone leave out', () => {
    const [fan, rings] = (['fan', 'rings'] as const).map(name => framesOf(name)[0]!)
    const ruled        = [fan, rings].map(frame => frame!.marks.join('').includes('tm-cycle-axis'))
    expect([fan!.box[3] > rings!.box[3], ...ruled]).toStrictEqual([true, true, false])
  })
})

describe('the fan’s playheads', () => {
  it.each([
    ['fan', 0, false],
    ['base', CRAFT.lane, true],
    ['soundings', CRAFT.lane, true],
    ['contoured', CRAFT.lane, true],
    ['grounds', CRAFT.lane, true]
  ] as const)('stands the %s take %i above the fan, with a craft where it flies one', (name, lane, craft) => {
    const [frame] = framesOf(name)
    expect([frame!.box[3] - framesOf('fan')[0]!.box[3], frame!.marks.join('').includes('tm-cycle-craft')])
      .toStrictEqual([lane, craft])
  })
})

describe('the swaths beneath the coast', () => {
  it('lays every frame’s swaths beneath the land’s tint and the shore’s pen line', () => {
    const drawn = framesOf('base').map(frame => frame.marks.join(''))
    const lit   = drawn.find(marks => marks.includes('tm-cycle-glow'))!
    expect(lit.indexOf('tm-cycle-glow')).toBeLessThan(lit.indexOf('tr-coast'))
  })
})

describe('the ground beneath the swaths', () => {
  it.each(['soundings', 'contoured', 'grounds'] as const)(
    'lays the %s take’s ground the same on every frame', name => {
      const grounds = framesOf(name).map(frame =>
        /<rect[^>]*tm-terrain-sea.*?(?=<g )/su.exec(frame.marks.join(''))![0])
      expect(new Set(grounds).size).toBe(1)
    }
  )

  it.each(['soundings', 'contoured', 'grounds'] as const)(
    'lays the %s take’s land and water beneath the swaths', name => {
      const lit = framesOf(name).map(frame => frame.marks.join('')).find(marks => marks.includes('tm-cycle-swath'))!
      expect(lit.lastIndexOf('tm-terrain-land')).toBeLessThan(lit.indexOf('tm-cycle-swath'))
    }
  )

  it('holds each level’s path once in a frame, which every use of it reaches', () => {
    const [frame] = framesOf('soundings')
    const held    = markup.elementsIn(frame!.marks.join(''))
    const levels  = held.filter(({ node }) => String(markup.attributeOf(node, 'href')).startsWith('#tm-reel-level-'))
    const paths   = levels.map(({ node }) => markup.attributeOf(node, 'href')!.slice(1))
    expect(paths.map(id => markup.carrying(held, 'id', id).node.tag))
      .toStrictEqual(SOUNDINGS.levels.map(() => 'path'))
  })

  it('leaves the plate as it stands beneath the base take', () => {
    expect(framesOf('base')[0]!.marks.join('')).not.toContain('tm-terrain')
  })
})

describe('the paint the swaths take', () => {
  it('colors the half swaths a step off the passes’ apricot, from the palette in the reel’s scheme',
    async () => {
      const painted = new RegExp(String.raw`color:\s*${PALETTE['apricot-ink']}`, 'u')
      expect(await sheetOf('base')).toMatch(painted)
    })

  it.each(['soundings', 'contoured', 'grounds'] as const)(
    'lights the %s take’s water in the passes’ apricot over land resvg reads as one color', async name => {
      const sheet = await sheetOf(name)
      const rules = [String.raw`\.tm-terrain \.tm-cycle-swath\s*\{\s*color:\s*${PALETTE.apricot}`,
                     String.raw`\.tm-terrain-${name} \.tm-terrain-land\s*\{\s*fill:\s*#`]
      expect(rules.map(rule => new RegExp(rule, 'u').test(sheet))).toStrictEqual([true, true])
    }
  )
})
