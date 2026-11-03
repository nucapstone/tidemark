import { describe, expect, it } from 'vitest'

import { CRAFT }             from '../../../lib/shared/front/aloft/aloft.ts'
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
    ['unrolled', CRAFT.lane, true],
    ['water', CRAFT.lane, true],
    ['feathered', CRAFT.lane, true]
  ] as const)('stands the %s take %i above the fan, with a craft where it flies one', (name, lane, craft) => {
    const [frame] = framesOf(name)
    expect([frame!.box[3] - framesOf('fan')[0]!.box[3], frame!.marks.join('').includes('tm-cycle-craft')])
      .toStrictEqual([lane, craft])
  })
})

describe('the swaths beneath the coast', () => {
  it('lays every frame’s swaths beneath the land’s tint and the shore’s pen line', () => {
    const drawn = framesOf('unrolled').map(frame => frame.marks.join(''))
    const lit   = drawn.find(marks => marks.includes('tm-cycle-light'))!
    expect(lit.indexOf('tm-cycle-light')).toBeLessThan(lit.indexOf('tr-coast'))
  })
})

describe('the paint the swaths take', () => {
  it('colors the half swaths a step off the passes’ apricot, from the palette in the reel’s scheme',
    async () => {
      const painted = new RegExp(String.raw`color:\s*${PALETTE['apricot-ink']}`, 'u')
      expect(await sheetOf('unrolled')).toMatch(painted)
    })
})
