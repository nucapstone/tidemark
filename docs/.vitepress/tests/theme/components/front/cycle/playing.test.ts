// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { Cycle }        from '../../../../../lib/shared/front/cycle/cycle.ts'
import { Network }      from '../../../../../lib/shared/front/cycle/network.ts'
import { Playing }      from '../../../../../theme/components/front/cycle/playing.ts'
import { frames, test } from '../../../../common/mounting.ts'

const NETWORK = new Network()
const PLACE   = NETWORK.most[0]!

/**
 * How many frames the clock has asked the browser for.
 */
const asked = (): number => vi.mocked(requestAnimationFrame).mock.calls.length

describe('playing the cycle', () => {
  test('starts from the cycle’s close where it has not run, and holds where it stood once stopped', () => {
    const playing = new Playing(NETWORK)
    playing.start()
    expect(playing.moment).toStrictEqual({ cycle: Cycle.closing(NETWORK), pointed: undefined })
    const held = new Cycle(NETWORK, 3)
    playing.cycle.value = held
    playing.stop()
    playing.start()
    expect(playing.moment.cycle).toBe(held)
  })

  test('holds the clock while a place is pointed at, even when the page lets it run again', () => {
    const playing = new Playing(NETWORK)
    playing.point(PLACE)
    playing.start()
    expect([playing.moment, asked()]).toStrictEqual([{ cycle: undefined, pointed: PLACE }, 0])
  })

  test('starts the cycle again from its close once the place is let go, only where the page lets it run', () => {
    const still = new Playing(NETWORK)
    still.point(PLACE)
    still.point()
    expect(still.moment).toStrictEqual({ cycle: undefined, pointed: undefined })
    const running = new Playing(NETWORK)
    running.start()
    running.cycle.value = new Cycle(NETWORK, 3)
    running.point(PLACE)
    running.point(PLACE)
    running.point()
    expect(running.moment.cycle).toStrictEqual(Cycle.closing(NETWORK))
  })
})

describe('the clock as the cycle plays', () => {
  test.each([
    {
      said  : 'a place is pointed at once the cycle runs',
      steps : (playing: Playing) => { playing.point(PLACE) }
    },
    {
      said  : 'a place is pointed at and let go once the page has stopped the cycle',
      steps : (playing: Playing) => {
        playing.stop()
        playing.point(PLACE)
        playing.point()
      }
    }
  ])('asks the browser for no further frame and holds the cycle where it stood once $said', ({ steps }) => {
    const playing = new Playing(NETWORK)
    const held    = new Cycle(NETWORK, 3)
    playing.start()
    playing.cycle.value = held
    const before = asked()
    steps(playing)
    frames(1 / 60)
    expect([playing.moment.cycle, asked()]).toStrictEqual([held, before])
  })
})
