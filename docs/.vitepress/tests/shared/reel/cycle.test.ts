import { describe, expect, it } from 'vitest'

import { Cycle }           from '../../../lib/shared/front/cycle/cycle.ts'
import { Network }         from '../../../lib/shared/front/cycle/network.ts'
import { Said }            from '../../../lib/shared/front/cycle/said.ts'
import { played, readout } from '../../../lib/shared/reel/cycle.ts'
import { REELING }         from '../../../lib/shared/reel/schemas.ts'
import * as markup         from '../../common/harness/markup.ts'
import { framesOf }        from '../../common/reel/frames.ts'

const MOMENTS = played(REELING.delay)

/**
 * The words `marks` sets, in the order it sets them.
 */
function words(marks: string): string[] {
  const held = markup.elementsIn(marks)
  return markup.wordsIn(held, held[0]!.node, 'text')
}

describe('the lap a reel plays', () => {
  it('plays the lap after the one the page opens on, the first that runs as every lap after it', () => {
    expect(new Set(MOMENTS.map(({ lap }) => lap))).toStrictEqual(new Set([2]))
  })

  it('steps on one frame at a time from the lap’s start to its close, never wrapping inside it', () => {
    const times = MOMENTS.map(({ time }) => time)
    expect([times[0]! < 0.1, times.slice(1).every((time, index) => time > times[index]!)])
      .toStrictEqual([true, true])
  })
})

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
