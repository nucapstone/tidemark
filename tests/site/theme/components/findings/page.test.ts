// @vitest-environment happy-dom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect }                 from 'vitest'
import { nextTick }                         from 'vue'

import * as gauges       from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found        from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { PassAcross }    from '../../../../../docs/.vitepress/theme/components/findings/crossing.tsx'
import { PageFilter }    from '../../../../../docs/.vitepress/theme/components/findings/filter.tsx'
import { GaugeGrouped }  from '../../../../../docs/.vitepress/theme/components/findings/gauge.tsx'
import { PASS, STATION } from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { test }          from '../../../common/findings/page.ts'

/**
 * The place west to east of the gauge the page opens on, and of the first
 * gauge east of it lacking the pass the page opens on.
 */
const OPENED = gauges.TRACED.findIndex(one => one.station === found.OPENS_AT)
const LACKS  = OPENED + 1 + gauges.TRACED.slice(OPENED + 1)
  .findIndex(one => !one.passes.some(trace => found.keyOf(trace) === found.OPENS.key))

/**
 * Steps the browser's history by `delta` and waits for the page to follow.
 */
async function stepped(delta: number): Promise<void> {
  const popped = new Promise(done => { window.addEventListener('popstate', done, { once: true }) })
  window.history.go(delta)
  await popped
  await nextTick()
}

/**
 * Presses the arrow to the east on the filter's map once for each gauge
 * between the gauge the page opens on and the one lacking its pass.
 */
const eastward = (widget: DOMWrapper<HTMLElement>): Promise<void> => gauges.TRACED.slice(OPENED, LACKS).reduce(
  async (pressed: Promise<void>) => {
    await pressed
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowRight' })
  },
  Promise.resolve()
)

describe('the pass every figure follows', () => {
  test.override({ frame: 'clocked' })

  test('moves with a gauge lacking it, every figure and the address on one pass', async () => {
    const widget = mount(PageFilter, { attachTo: document.body })
    const across = mount(PassAcross)
    const gauged = mount(GaugeGrouped)
    await nextTick()
    await widget.get('[data-filter=key]').trigger('click')
    await flushPromises()
    await eastward(new DOMWrapper(document.body))
    await flushPromises()
    const trace    = gauges.tracedOf(STATION.value).passes.find(one => found.keyOf(one) === PASS.value)!
    const crossing = gauges.crossedOf(gauges.crossingOf(PASS.value), STATION.value)
    expect([STATION.value, PASS.value === found.OPENS.key]).toEqual([gauges.TRACED[LACKS]!.station, false])
    expect(gauged.findAll('.border-t').at(-1)!.text()).toContain(`${found.dayOf(trace)} · pass ${trace.pass}`)
    expect(across.get('[data-visual=crossing]').text())
      .toContain(`${found.dayOf(crossing)} · pass ${crossing.pass}`)
    expect(new URLSearchParams(location.search).get('pass')).toBe(PASS.value.replace('/', '-'))
  })
})

describe('the browser’s history of picks', () => {
  test('returns to the pick before on the back button, from a figure’s press', async () => {
    window.history.replaceState(null, '', '/')
    mount(PageFilter, { attachTo: document.body })
    const across = mount(PassAcross, { attachTo: document.body })
    await nextTick()
    const was    = [STATION.value, PASS.value]
    const bars   = across.findAll('[data-part=bar]')
    await bars.find(mark => mark.attributes('data-station') !== STATION.value)!.trigger('click')
    await nextTick()
    const picked = STATION.value
    await stepped(-1)
    const asked  = new URLSearchParams(location.search).get('gauge')
    expect([picked === was[0], [STATION.value, PASS.value], asked]).toStrictEqual([false, was, was[0]])
  })

  test('steps back and forward through passes the gauge never crossed, each held as picked', async () => {
    window.history.replaceState(null, '', '/')
    mount(PageFilter, { attachTo: document.body })
    const across = mount(PassAcross, { attachTo: document.body })
    await nextTick()
    const held   = new Set(gauges.tracedOf(STATION.value).passes.map(found.keyOf))
    const stems  = across.findAll('[data-pass]').filter(mark => !held.has(mark.attributes('data-pass')!))
    const picked = [stems[5]!, stems[20]!].map(mark => mark.attributes('data-pass')!)
    await stems[5]!.trigger('click')
    await nextTick()
    await stems[20]!.trigger('click')
    await nextTick()
    await stepped(-1)
    expect(PASS.value).toBe(picked[0])
    await stepped(1)
    expect(PASS.value).toBe(picked[1])
  })
})

describe('the entry the page opened on', () => {
  test('keeps the router’s state on the entry the page opened on, beside the scroll it stood at', async () => {
    window.history.replaceState({ path: '/' }, '', '/')
    mount(PageFilter, { attachTo: document.body })
    const across = mount(PassAcross, { attachTo: document.body })
    await nextTick()
    await across.findAll('[data-part=bar]').find(mark => mark.attributes('data-station') !== STATION.value)!
      .trigger('click')
    await nextTick()
    await stepped(-1)
    expect(window.history.state).toStrictEqual({ path: '/', scrollPosition: window.scrollY })
  })

  test('writes the gauge and the pass an address moves the pick to over the entry it opened on', async () => {
    const gauge = gauges.TRACED.find(one => one.station !== found.OPENS_AT)!.station
    window.history.replaceState(null, '', `/?gauge=${gauge}`)
    const length = window.history.length
    mount(PageFilter, { attachTo: document.body })
    await nextTick()
    const asked  = new URLSearchParams(location.search)
    expect([asked.get('gauge'), asked.get('pass'), window.history.length])
      .toStrictEqual([gauge, PASS.value.replace('/', '-'), length])
  })
})
