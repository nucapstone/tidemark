// @vitest-environment happy-dom
import { DURATIONS }                        from '@tidemark/kit/drawing'
import { noop }                             from '@vueuse/core'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, vi } from 'vitest'
import { computed, h, nextTick }            from 'vue'

import * as gauges                     from '../../../../lib/shared/findings/gauges.ts'
import * as found                      from '../../../../lib/shared/findings/traces.ts'
import { STATION, pickOf }             from '../../../../theme/components/findings/page.ts'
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
let capsWidth: typeof import('../../../../theme/components/findings/key.tsx').capsWidth
/**
 * The tick row under test, imported beside the measure.
 */
let ticksOf: typeof import('../../../../theme/components/findings/key.tsx').ticksOf

/**
 * Stands a canvas in for the one happy-dom lacks, each detail as wide as its
 * letters at `EACH.width` apiece.
 */
const measuring = (): void => {
  const pen = { font: '', measureText: (detail: string) => ({ width: detail.length * EACH.width }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
}

describe('a gauge’s detail measured for the filter', () => {
  beforeEach(async () => {
    vi.resetModules()
    const fresh = await import('../../../../theme/components/findings/key.tsx')
    capsWidth   = fresh.capsWidth
    ticksOf     = fresh.ticksOf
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
})

describe('the ticks over the filter', () => {
  beforeEach(async () => {
    vi.resetModules()
    ticksOf = (await import('../../../../theme/components/findings/key.tsx')).ticksOf
  })

  test.for([
    { count: 1, on: -1, said: 'Sets 1 figure', ticks: ['false'], wide: 117 },
    { count: 3, on: 2, said: 'Figure 3 of 3', ticks: ['false', 'false', 'true'], wide: 126 }
  ])('draws $count ticks, the one at $on filled, its words as wide as the widest it takes', ({ count, on, said, ticks, wide }) => {
    void facing()
    measuring()
    EACH.width = 9
    const row = mount(() => ticksOf(count, on))
    expect([row.text(), row.findAll('circle').map(tick => tick.attributes('data-on')), row.get('span').attributes('style')])
      .toStrictEqual([said, ticks, `width: ${wide}px;`])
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

describe('the page filter flight', () => {
  test.override({ frame: 'clocked' })

  test('sends a dot from a pressed gauge into the key, which lights as it lands and goes out a pulse later', async () => {
    const landing = Promise.withResolvers<void>()
    const flown   = vi.spyOn(Element.prototype, 'animate').mockImplementation(() =>
      ({ cancel: noop, finished: landing.promise }) as unknown as Animation)
    const widget = await mounted()
    const other  = gauges.TRACED.find(one => one.station !== found.OPENS_AT)!
    await (await marked(other.station)).trigger('click')
    await flushPromises()
    const [frames, timing] = flown.mock.calls[0]! as [Keyframe[], KeyframeAnimationOptions]
    const flying = litIn(widget)
    landing.resolve()
    await flushPromises()
    const landed = litIn(widget)
    await after(DURATIONS.pulse)
    expect([STATION.value, frames[0]!.transform, frames.at(-1)!.opacity, timing.duration, flying, landed, litIn(widget)])
      .toStrictEqual([other.station, 'translate(125px, 405px) scale(1)', 0, DURATIONS.travel, '0', '1', '0'])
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
