// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, vi } from 'vitest'
import { nextTick } from 'vue'

import { Cycle } from '../../../../../lib/shared/front/cycle/cycle.ts'
import {
  CARD, CROSSING, FLIGHT, MIDDLE, NETWORK, animating, made, sky, sought
} from '../../../../common/front/skied.ts'
import { mounted } from '../../../../common/front/widget.ts'
import { test }    from '../../../../common/harness/mounting.ts'

const at = (days: number): Cycle => new Cycle(NETWORK, FLIGHT.day + days, 2)

beforeEach(animating)

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the flares on the card', () => {
  test('stands one rig of four parts for each pass, each animation paused', async () => {
    const { widget } = await sky()
    expect(widget.findAll('.tr-cycle-flare').length).toBe(NETWORK.flights.length)
    expect(made.length).toBe(NETWORK.flights.length * 4)
    expect(made.every(({ animation: one }) => one.pause.mock.calls.length === 1)).toBe(true)
    widget.unmount()
  })

  test('sets each animation from the crossing at fit', async () => {
    const { widget } = await sky()
    const [first] = made
    expect(first!.animation.effect.updateTiming).toHaveBeenCalled()
    expect(first!.animation.effect.setKeyframes).toHaveBeenCalled()
    widget.unmount()
  })

  test('hides every flare from a reader who prefers reduced motion', async () => {
    const { widget } = await sky()
    expect(widget.findAll('.tr-cycle-flare').every(rig => rig.classes('motion-reduce:hidden'))).toBe(true)
    widget.unmount()
  })

  test('cancels its animations as it leaves the page', async () => {
    const { widget } = await sky()
    widget.unmount()
    expect(made.every(({ animation: one }) => one.cancel.mock.calls.length === 1)).toBe(true)
  })

  test('waits for a card with a size', async () => {
    vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue({ ...CARD, height: 0, width: 0 } as DOMRect)
    const { widget } = await sky()
    expect(made[0]!.animation.effect.setKeyframes).not.toHaveBeenCalled()
    widget.unmount()
  })
})

describe('the flares on the map’s clock', () => {
  test('seeks every part of the flare to where the map’s clock puts it', async () => {
    const { playing, widget } = await sky()
    playing.cycle.value = at(MIDDLE)
    await nextTick()
    const want = CROSSING.moment(at(MIDDLE))
    expect(want).toBeGreaterThan(0)
    expect(sought(widget)).toStrictEqual([want, want, want, want])
    widget.unmount()
  })

  test('leaves a flare whose swath is not crossing at the start of its frames', async () => {
    const { playing, widget } = await sky()
    playing.cycle.value = at(MIDDLE)
    await nextTick()
    playing.cycle.value = at(CROSSING.closes + 0.1)
    await nextTick()
    expect(sought(widget)).toStrictEqual([0, 0, 0, 0])
    widget.unmount()
  })

  test('holds where the clock holds, and moves back with a clock set back', async () => {
    vi.useFakeTimers()
    const { playing, widget } = await sky()
    playing.cycle.value = at(MIDDLE)
    await nextTick()
    const held = sought(widget)
    playing.stop()
    await vi.advanceTimersByTimeAsync(1000)
    expect(sought(widget)).toStrictEqual(held)
    playing.cycle.value = at(MIDDLE - 0.2)
    await nextTick()
    expect(sought(widget)[0]).toBeCloseTo(held[0]! - 200, 6)
    widget.unmount()
  })
})

describe('the flares as the clock runs', () => {
  test('hides the flare while a reader points at a place, and takes it up again after', async () => {
    const { playing, widget } = await sky()
    playing.cycle.value = at(MIDDLE)
    await nextTick()
    playing.pointed.value = NETWORK.ringed[0]
    await nextTick()
    expect(sought(widget)).toStrictEqual([0, 0, 0, 0])
    playing.pointed.value = undefined
    await nextTick()
    expect(sought(widget)[0]).toBeGreaterThan(0)
    widget.unmount()
  })

  test('touches no frames and makes no node as the clock runs', async () => {
    const { playing, widget } = await sky()
    const framed = made.map(({ animation: one }) => one.effect.setKeyframes.mock.calls.length)
    const spies  = [vi.spyOn(document, 'createElement'), vi.spyOn(document, 'createElementNS')]
    playing.cycle.value = at(0.1)
    await nextTick()
    playing.cycle.value = at(0.2)
    await nextTick()
    expect(spies.map(spy => spy.mock.calls.length)).toStrictEqual([0, 0])
    expect(made.map(({ animation: one }) => one.effect.setKeyframes.mock.calls.length)).toStrictEqual(framed)
    widget.unmount()
  })
})

describe('the stars on the card', () => {
  test('stand only under the dark scheme, each clear of the card’s words', async () => {
    const { widget } = await sky()
    const field = widget.get('svg')
    expect(field.classes()).toEqual(expect.arrayContaining(['hidden', 'dark:block']))
    expect(widget.findAll('circle').length).toBeGreaterThan(0)
    widget.unmount()
  })

  test('leave out every star a word stands over', async () => {
    const all = await sky()
    const counted = all.widget.findAll('circle').length
    all.widget.unmount()
    const worded = await sky(['a-word'])
    expect(worded.widget.findAll('circle').length).toBe(0)
    expect(counted).toBeGreaterThan(0)
    worded.widget.unmount()
  })
})

describe('the card in the widget', () => {
  test('draws the sky and none of the light it used to carry', () => {
    const widget = mounted()
    const card   = widget.get('.tr-cycle-sky').element.parentElement!
    expect(card.querySelector('.tr-terrain-sea, g[transform^="rotate("]')).toBeNull()
    expect(card.querySelectorAll('[data-worded]').length).toBeGreaterThan(5)
    widget.unmount()
  })
})
