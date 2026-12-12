// @vitest-environment happy-dom
import { DURATIONS }                        from '@tidemark/kit/drawing'
import { noop }                             from '@vueuse/core'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, vi } from 'vitest'
import { computed, h, nextTick }            from 'vue'

import * as gauges                     from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found                      from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { STATION, pickOf }             from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { mounted }                     from '../../../common/findings/page.ts'
import { after, asking, facing, test } from '../../../common/harness/mounting.ts'

/**
 * The pixels each letter takes on the canvas the details are measured on.
 */
const EACH = { width: 9 }
/**
 * The measure under test, imported afresh before each test, so each test
 * meets a module that has listened to no page's faces yet.
 */
let capsWidth: typeof import('../../../../../docs/.vitepress/theme/components/findings/key.tsx').capsWidth
/**
 * The tick row under test, imported beside the measure.
 */
let ticksOf: typeof import('../../../../../docs/.vitepress/theme/components/findings/key.tsx').ticksOf

/**
 * Stands a canvas in for the one happy-dom lacks, each detail as wide as its
 * letters at `EACH.width` apiece.
 */
const measuring = (): void => {
  const pen = { font: '', measureText: (detail: string) => ({ width: detail.length * EACH.width }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
}

/**
 * Stands in a new canvas, apart from any set before it, each detail as wide
 * as its letters at `width` apiece.
 */
const standing = (width: number): void => {
  const pen = { font: '', measureText: (detail: string) => ({ width: detail.length * width }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
}

describe('a gauge’s detail measured for the filter', () => {
  beforeEach(async () => {
    vi.resetModules()
    capsWidth = (await import('../../../../../docs/.vitepress/theme/components/findings/key.tsx')).capsWidth
  })

  test('measures the detail again once a face loads, holding no width while the faces load', async () => {
    void facing('loading')
    measuring()
    EACH.width = 9
    const wide = computed(() => capsWidth('No pass pairs'))
    const before = wide.value
    EACH.width = 10
    document.fonts.dispatchEvent(new Event('loadingdone'))
    await Promise.resolve()
    expect([before, wide.value]).toStrictEqual([117, 130])
  })

  test('holds the width it measured once the faces have loaded', () => {
    void facing()
    measuring()
    EACH.width = 9
    const first = capsWidth('2026-09-19')
    EACH.width = 12
    expect([first, capsWidth('2026-09-19'), capsWidth('2026-09-20')]).toStrictEqual([90, 90, 120])
  })

  test('measures a new detail on the canvas the page holds now, whatever canvas measured the one before', () => {
    void facing()
    standing(9)
    const first = capsWidth('2026-09-19')
    standing(7)
    expect([first, capsWidth('2026-09-20')]).toStrictEqual([90, 70])
  })

  test('measures nothing where the page gives no canvas, then measures once it gives one', () => {
    void facing()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const none = capsWidth('2026-09-19')
    standing(9)
    expect([none, capsWidth('2026-09-19')]).toStrictEqual([0, 90])
  })
})

describe('the ticks over the filter', () => {
  beforeEach(async () => {
    vi.resetModules()
    ticksOf = (await import('../../../../../docs/.vitepress/theme/components/findings/key.tsx')).ticksOf
  })

  test.for([
    { count: 1, on: -1, said: 'Sets 1 figure', ticks: [false], wide: 117 },
    { count: 3, on: 2, said: 'Figure 3 of 3', ticks: [false, false, true], wide: 126 },
    { count: 100, on: -1, said: 'Sets 100 figures', ticks: Array.from({ length: 100 }, () => false), wide: 153 }
  ])('draws $count ticks, the one at $on filled, its words as wide as the widest it takes', ({ count, on, said, ticks, wide }) => {
    void facing()
    measuring()
    EACH.width = 9
    const row = mount(() => ticksOf(count, on))
    expect([row.text(), row.findAll('circle').map(tick => tick.attributes('data-on') !== undefined), row.get('span').attributes('style')])
      .toStrictEqual([said, ticks, `width: ${wide}px;`])
  })

  test('fills a tick through the attribute that marks it on, leaving the others clear', () => {
    void facing()
    const tick = mount(() => ticksOf(1, 0)).get('circle')
    expect([tick.classes('fill-transparent'), tick.classes('data-on:fill-link'), tick.classes('fill-link')])
      .toStrictEqual([true, true, false])
  })

  test('seats the row as the page’s figure pill while it stands, and none once it goes', async () => {
    void facing()
    const { PILL } = await import('../../../../../docs/.vitepress/theme/components/findings/dock.ts')
    const row      = mount(() => ticksOf(2, 0))
    const seated   = PILL.value
    row.unmount()
    expect([seated === row.element, PILL.value]).toStrictEqual([true, null])
  })
})

/**
 * Sets a mark naming the gauge `station` on the page, as a figure draws it,
 * its box `x` px across the window.
 */
async function marked(station: string, x = 120): Promise<DOMWrapper<Element>> {
  const mark = mount(() => h('button', pickOf(station, station)), { attachTo: document.body })
  vi.spyOn(mark.element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 20, width: 20, x, y: 400 }))
  await nextTick()
  return new DOMWrapper(mark.element)
}

/**
 * Reads whether the filter's own word stands filled.
 */
const litIn = (widget: DOMWrapper<HTMLElement>): string =>
  widget.get<HTMLElement>('[data-filter=key] > span > span:last-child').element.style.getPropertyValue('--tm-water')

/**
 * Mounts the page filter, its key's glyph boxed at the window's lower right,
 * and presses a gauge other than the one the page opens on, each flight
 * finishing as `finished` settles.
 *
 * Returns:
 *   The frames and the timing the dot flew by, the gauge pressed, and the
 *   page.
 */
async function launched(finished: Promise<void>): Promise<{
  frames  : Keyframe[]
  station : string
  timing  : KeyframeAnimationOptions
  widget  : DOMWrapper<HTMLElement>
}> {
  const flown  = vi.spyOn(Element.prototype, 'animate').mockImplementation(() =>
    ({ cancel: noop, finished }) as unknown as Animation)
  const widget = await mounted()
  const other  = gauges.TRACED.find(one => one.station !== found.OPENS_AT)!
  vi.spyOn(widget.get('[data-filter=key] svg').element, 'getBoundingClientRect')
    .mockReturnValue(DOMRect.fromRect({ height: 20, width: 20, x: 900, y: 700 }))
  await (await marked(other.station)).trigger('click')
  await flushPromises()
  const [frames, timing] = flown.mock.calls[0]! as [Keyframe[], KeyframeAnimationOptions]
  return { frames, station: other.station, timing, widget }
}

describe('the page filter flight path', () => {
  test('bends the dot up from the pressed gauge and lands it shrunk on the middle of the key', async () => {
    const { frames } = await launched(Promise.withResolvers<void>().promise)
    expect(frames.map(frame => frame.transform)).toMatchInlineSnapshot(`
      [
        "translate(125px, 405px) scale(1)",
        "translate(173.75px, 392.109375px) scale(0.975)",
        "translate(222.5px, 383.4375px) scale(0.95)",
        "translate(271.25px, 378.984375px) scale(0.925)",
        "translate(320px, 378.75px) scale(0.9)",
        "translate(368.75px, 382.734375px) scale(0.875)",
        "translate(417.5px, 390.9375px) scale(0.85)",
        "translate(466.25px, 403.359375px) scale(0.825)",
        "translate(515px, 420px) scale(0.8)",
        "translate(563.75px, 440.859375px) scale(0.775)",
        "translate(612.5px, 465.9375px) scale(0.75)",
        "translate(661.25px, 495.234375px) scale(0.725)",
        "translate(710px, 528.75px) scale(0.7)",
        "translate(758.75px, 566.484375px) scale(0.675)",
        "translate(807.5px, 608.4375px) scale(0.6499999999999999)",
        "translate(856.25px, 654.609375px) scale(0.625)",
        "translate(905px, 705px) scale(0.6)",
      ]
    `)
  })
})

describe('the page filter flight', () => {
  test.override({ frame: 'clocked' })

  test('sends a dot from a pressed gauge into the key, which lights as it lands and goes out a pulse later', async () => {
    const landing                             = Promise.withResolvers<void>()
    const { frames, station, timing, widget } = await launched(landing.promise)
    const flying = litIn(widget)
    landing.resolve()
    await flushPromises()
    const landed = litIn(widget)
    await after(DURATIONS.pulse)
    expect([STATION.value, frames.at(-1)!.opacity, timing.duration, flying, landed, litIn(widget)])
      .toStrictEqual([station, 0, DURATIONS.travel, '0', '1', '0'])
  })

  test('stops a dot still flying when a second press sends another', async () => {
    const cancel = vi.fn<() => void>()
    vi.spyOn(Element.prototype, 'animate').mockImplementation(() =>
      ({ cancel, finished: Promise.withResolvers<void>().promise }) as unknown as Animation)
    await mounted()
    const [first, second] = gauges.TRACED.filter(one => one.station !== found.OPENS_AT)
    await (await marked(first!.station)).trigger('click')
    await flushPromises()
    const before = cancel.mock.calls.length
    await (await marked(second!.station, 300)).trigger('click')
    await flushPromises()
    expect([before, cancel.mock.calls.length]).toStrictEqual([0, 1])
  })

  test('lights the key at the press with no dot under reduced motion', async () => {
    await asking('reduce')
    const flown  = vi.spyOn(Element.prototype, 'animate')
    const widget = await mounted()
    await (await marked(found.OPENS_AT)).trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect([flown.mock.calls.length, litIn(widget)]).toStrictEqual([0, '1'])
  })
})
