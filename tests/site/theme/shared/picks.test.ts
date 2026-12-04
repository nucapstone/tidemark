// @vitest-environment happy-dom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect }                 from 'vitest'
import { nextTick }                         from 'vue'

import { BrookAgainstHarbor } from '../../../../docs/.vitepress/theme/components/neighbors/brook.tsx'
import { TwoCauses }          from '../../../../docs/.vitepress/theme/components/neighbors/causes.tsx'
import { PASS, STATION }      from '../../../../docs/.vitepress/theme/shared/picks.ts'
import { test }               from '../../common/findings/page.ts'
import { FIGURES, PASSES }    from '../../common/findings/pressed.ts'

/**
 * Every figure whose press on a mark also shows its readout, under the marks
 * a press picks by, the page's pick each holds, and the attribute naming the
 * gauge or the pass of a mark.
 */
const READOUTS = [
  { figure: TwoCauses, held: STATION, marks: '[data-part=row]', name: 'a row of the target biases', named: 'data-station' },
  { figure: BrookAgainstHarbor, held: PASS, marks: '[data-part=pass]', name: 'a pass at the brook', named: 'data-pass' }
]

describe('the gauge every figure follows', () => {
  test.for(FIGURES.flatMap(one => [
    { ...one, press: { event: 'click', key: undefined } },
    { ...one, press: { event: 'keydown', key: 'Enter' } }
  ]))('picks the gauge of $name pressed by $press.event, '
    + 'every mark of it pressed', async ({ figure, marks, press }) => {
    const widget = mount(figure, { attachTo: document.body })
    await nextTick()
    const other  = widget.findAll(`${marks}[data-station]`).find(mark => mark.attributes('data-station') !== STATION.value)!
    const picked = other.attributes('data-station')!
    await other.trigger(press.event, { key: press.key })
    expect([STATION.value, widget.findAll(`${marks}[data-station="${picked}"]`).map(mark => mark.attributes('aria-pressed'))])
      .toStrictEqual([picked, widget.findAll(`${marks}[data-station="${picked}"]`).map(() => 'true')])
  })

  test.for(FIGURES)('follows a gauge picked elsewhere on $name', async ({ figure, marks }) => {
    const widget = mount(figure, { attachTo: document.body })
    await nextTick()
    const other  = widget.findAll(`${marks}[data-station]`).find(mark => mark.attributes('data-station') !== STATION.value)!
    STATION.value = other.attributes('data-station')!
    await nextTick()
    expect(widget.findAll(`${marks}[aria-pressed=true]`).map(mark => mark.attributes('data-station')))
      .toStrictEqual(widget.findAll(`${marks}[data-station="${STATION.value}"]`).map(() => STATION.value))
  })
})

describe('the figures whose press also shows a readout', () => {
  test.for(READOUTS)('picks the gauge or the pass of $name and shows it alone', async ({ figure, held, marks, named }) => {
    const widget = mount(figure, { attachTo: document.body })
    await nextTick()
    const other  = widget.findAll(marks).find(mark => mark.attributes(named) !== held.value)!
    const picked = other.attributes(named)!
    await other.trigger('click')
    expect([held.value, widget.findAll(`${marks}[aria-pressed=true]`).map(mark => mark.attributes(named))])
      .toStrictEqual([picked, [picked]])
  })
})

/**
 * Reads the key of the pass a pass mark names.
 */
const keyIn = (mark: DOMWrapper<Element>): string => mark.attributes('data-pass')!

describe('the pass every figure follows', () => {
  test.for(PASSES.flatMap(one => [
    { ...one, press: { event: 'click', key: undefined } },
    { ...one, press: { event: 'keydown', key: ' ' } }
  ]))('picks the pass of $name pressed by $press.event, '
    + 'its mark pressed', async ({ figure, press, runs }) => {
    const widget = mount(figure, { attachTo: document.body })
    await nextTick()
    const run    = widget.find(runs)
    const other  = run.findAll('[data-pass]').find(mark => mark.attributes('data-pass') !== PASS.value)!
    const picked = other.attributes('data-pass')!
    await other.trigger(press.event, { key: press.key })
    expect([PASS.value, run.findAll(`[data-pass="${picked}"][aria-pressed=true]`).length > 0])
      .toStrictEqual([picked, true])
  })

  test.for(PASSES)('stops the Tab key once in each run of $name, '
                 + 'the arrow keys stepping the pass', async ({ figure, runs }) => {
    const widget = mount(figure, { attachTo: document.body })
    await nextTick()
    const stops  = widget.findAll(runs).map(run => run.findAll('[data-pass][tabindex="0"]').map(keyIn))
    const keys   = [...new Set(widget.find(runs).findAll('[data-pass]').map(keyIn))]
    const was    = stops[0]![0]!
    await widget.find(runs).trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(stops.map(one => one.length)).toStrictEqual(stops.map(() => 1))
    expect([PASS.value, (document.activeElement as SVGElement | null)?.dataset.pass])
      .toStrictEqual([keys[keys.indexOf(was) + 1], keys[keys.indexOf(was) + 1]])
  })

  test.for(PASSES)('holds the pass on $name at a key that steps nothing', async ({ figure, runs }) => {
    const widget = mount(figure, { attachTo: document.body })
    await nextTick()
    const was    = PASS.value
    await widget.find(runs).trigger('keydown', { key: 'a' })
    expect(PASS.value).toBe(was)
  })
})

describe('the marks a press picks by', () => {
  test.for([
    ...FIGURES.map(({ figure, marks, name }) => ({ figure, name, picks: `${marks}[data-station]` })),
    ...READOUTS.map(({ figure, marks, name }) => ({ figure, name, picks: marks })),
    ...PASSES.map(({ figure, name, runs }) => ({ figure, name, picks: `${runs} [data-pass]` }))
  ])('show the pointer and a focus ring on $name '
   + 'and name what the press picks', async ({ figure, picks }) => {
    const widget = mount(figure, { attachTo: document.body })
    await nextTick()
    const marks  = widget.findAll(picks)
    expect(marks.length).toBeGreaterThan(0)
    expect(marks.map(mark => [
      mark.classes('cursor-pointer'),
      mark.classes('focus-visible:[&>:first-child]:stroke-link'),
      mark.attributes('role'),
      Boolean(mark.attributes('aria-label'))
    ])).toStrictEqual(marks.map(() => [true, true, 'button', true]))
  })
})
