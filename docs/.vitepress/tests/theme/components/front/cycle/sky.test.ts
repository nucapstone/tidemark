// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, vi } from 'vitest'
import { markRaw, nextTick } from 'vue'

import { Cycle }    from '../../../../../lib/shared/front/cycle/cycle.ts'
import { Layout }   from '../../../../../lib/shared/front/cycle/layout.ts'
import { SETTLING } from '../../../../../lib/shared/front/cycle/schemas.ts'
import { Crossing } from '../../../../../lib/shared/front/cycle/sky.ts'
import {
  CARD, CROSSING, FLIGHT, MIDDLE, NETWORK, animating, animationOf, made, sky, sought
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

describe('the flares fit to their crossing', () => {
  test.each([
    ['.tr-cycle-flare', 'rig'],
    ['.tr-cycle-flare-core', 'core'],
    ['.tr-cycle-flare-spike', 'spike'],
    ['.tr-cycle-flare-thread', 'thread']
  ] as const)('sets the animation on %s from the crossing’s %s frames and its duration', async (mark, part) => {
    const { widget } = await sky()
    const { effect } = animationOf(widget, mark)
    expect(effect.updateTiming).toHaveBeenLastCalledWith({ duration: CROSSING.duration })
    expect(effect.setKeyframes).toHaveBeenLastCalledWith(CROSSING.frames[part])
    widget.unmount()
  })

  test('draws the thread as long as the crossing sets it', async () => {
    const { widget } = await sky()
    const { width }  = widget.get<HTMLElement>(`[data-pass="${FLIGHT.number}"] .tr-cycle-flare-thread`).element.style
    expect(Number(width.slice(0, -2))).toBeCloseTo(CROSSING.thread, 3)
    widget.unmount()
  })

  test('seeks a held flare to where a new layout of the map puts it', async () => {
    const { playing, widget } = await sky()
    playing.cycle.value = at(MIDDLE)
    await nextTick()
    playing.stop()
    const layout = markRaw(new Layout(NETWORK.plate, { scale: 1, size: [640, 700] }))
    await widget.setProps({ layout })
    await nextTick()
    const want = new Crossing(FLIGHT, { layout, network: NETWORK, spec: SETTLING }, [CARD.width, CARD.height]).moment(at(MIDDLE))
    expect([want > 0, want === CROSSING.moment(at(MIDDLE))]).toStrictEqual([true, false])
    expect(sought(widget)).toStrictEqual([want, want, want, want])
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
  test('draws the sky beneath the card’s words', () => {
    const widget = mounted()
    const card   = widget.get('.tr-cycle-sky').element.parentElement!
    expect(card.querySelectorAll('[data-worded]').length).toBeGreaterThan(5)
    widget.unmount()
  })
})
