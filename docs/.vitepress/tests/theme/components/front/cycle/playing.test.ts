// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'
import { computed }             from 'vue'

import { Cycle }        from '../../../../../lib/shared/front/cycle/cycle.ts'
import { Network }      from '../../../../../lib/shared/front/cycle/network.ts'
import { Playing }      from '../../../../../theme/components/front/cycle/playing.ts'
import { LAYOUT, NAMES } from '../../../../common/front/cycle.ts'
import { frames, test } from '../../../../common/harness/mounting.ts'

const NETWORK = new Network()
const PLACE   = NETWORK.most[0]!
const OTHER   = NETWORK.places.find(place => place !== PLACE)!

/**
 * How many frames the clock has asked the browser for.
 */
const asked = (): number => vi.mocked(requestAnimationFrame).mock.calls.length

describe('playing the cycle', () => {
  test('starts from the cycle’s close where it has not run, and holds where it stood once stopped', () => {
    const playing = new Playing(NETWORK)
    playing.start()
    expect(playing.moment)
      .toStrictEqual({ cycle: Cycle.closing(NETWORK), focused: false, pointed: undefined })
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
    expect([playing.moment, asked()]).toStrictEqual([{ cycle: undefined, focused: false, pointed: PLACE }, 0])
  })

  test('starts the cycle again from its close once the place is let go, only where the page lets it run', () => {
    const still = new Playing(NETWORK)
    still.point(PLACE)
    still.point()
    expect(still.moment).toStrictEqual({ cycle: undefined, focused: false, pointed: undefined })
    const running = new Playing(NETWORK)
    running.start()
    running.cycle.value = new Cycle(NETWORK, 3)
    running.point(PLACE)
    running.point(PLACE)
    running.point()
    expect(running.moment.cycle).toStrictEqual(Cycle.closing(NETWORK))
  })
})

describe('the keyboard’s focus on a place', () => {
  test('holds the place it stands on as pointing does, and marks that the focus holds it', () => {
    const playing = new Playing(NETWORK)
    playing.start()
    const before = asked()
    playing.focus(PLACE)
    frames(1 / 60)
    expect([playing.moment.focused, playing.moment.pointed, asked()]).toStrictEqual([true, PLACE, before])
  })

  test('hands the place to a pointer that reaches it, which holds it as pointing alone does', () => {
    const playing = new Playing(NETWORK)
    playing.focus(PLACE)
    playing.point(PLACE)
    expect([playing.moment.focused, playing.moment.pointed]).toStrictEqual([false, PLACE])
  })

  test('keeps a pointer’s hold on another place once the focus leaves the plate', () => {
    const playing = new Playing(NETWORK)
    playing.focus(PLACE)
    playing.point(OTHER)
    playing.focus()
    expect([playing.moment.focused, playing.moment.pointed]).toStrictEqual([false, OTHER])
  })

  test('leaves the cycle running on once the focus leaves after a pointer has let its place go', () => {
    const playing = new Playing(NETWORK)
    const ran     = new Cycle(NETWORK, 3)
    playing.start()
    playing.focus(PLACE)
    playing.point(OTHER)
    playing.point()
    playing.cycle.value = ran
    playing.focus()
    expect(playing.moment.cycle).toBe(ran)
  })

  test.each([
    { cycle: undefined,              ready: (): void => {},                     where: 'holds it still' },
    { cycle: Cycle.closing(NETWORK), ready: (playing: Playing) => playing.start(), where: 'lets it run'    }
  ])('lets the place go once the focus leaves, starting the cycle again '
   + 'where the page $where', ({ cycle, ready }) => {
    const playing = new Playing(NETWORK)
    ready(playing)
    playing.focus(PLACE)
    playing.focus()
    expect([playing.moment.cycle, playing.moment.focused]).toStrictEqual([cycle, false])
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

describe('what stands still of the plate', () => {
  test('is drawn again when a place is pointed at, and not as the clock runs', () => {
    const playing = new Playing(NETWORK)
    const drawn   = vi.fn<() => ReturnType<Playing['standing']>>(() => playing.standing(LAYOUT, NAMES))
    const held    = computed(drawn)
    expect(held.value.dots).toBeTruthy()
    playing.cycle.value = new Cycle(NETWORK, 5)
    expect(held.value.dots).toBeTruthy()
    expect(drawn).toHaveBeenCalledOnce()
    playing.point(PLACE)
    expect(held.value.dots).toBeTruthy()
    expect(drawn).toHaveBeenCalledTimes(2)
  })
})
