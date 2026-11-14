// @vitest-environment happy-dom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect }                 from 'vitest'
import { nextTick }                         from 'vue'

import { PassAcross }    from '../../../../theme/components/findings/crossing.tsx'
import { GaugeGrouped }  from '../../../../theme/components/findings/gauge.tsx'
import { ChangeJumps }   from '../../../../theme/components/findings/jumps.tsx'
import { PassLanes }     from '../../../../theme/components/findings/lanes.tsx'
import { SpreadRings }   from '../../../../theme/components/findings/rings.tsx'
import { PASS, STATION } from '../../../../theme/components/findings/page.ts'
import { test }          from '../../../common/findings/page.ts'

/**
 * Every Findings figure drawing gauges a reader presses, under the marks
 * naming them, and each figure beside each way a press reaches a mark.
 */
const FIGURES = [
  { figure: PassAcross, marks: '[data-part=bar]', name: 'a bar across the gauges' },
  { figure: PassLanes, marks: '[data-visual=lanes] g', name: 'a dot on the lanes' },
  { figure: ChangeJumps, marks: '[data-part=row]', name: 'a row of the jump at each gauge' },
  { figure: SpreadRings, marks: '[data-part=gauge]', name: 'a gauge’s ring on the coast' }
]
const PRESSED = FIGURES.flatMap(one => [
  { ...one, press: { event: 'click', key: undefined } },
  { ...one, press: { event: 'keydown', key: 'Enter' } }
])

describe('the gauge every figure follows', () => {
  test.for(PRESSED)('picks the gauge of $name pressed by $press.event, every mark of it pressed', async ({ figure, marks, press }) => {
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

/**
 * Every Findings figure drawing passes a reader presses, under the runs of
 * marks naming them, each run one stop of the Tab key.
 */
const PASSES = [
  { figure: GaugeGrouped, name: 'a dot on one gauge’s charts', runs: 'svg[role=group]:has([data-pass])' },
  { figure: PassAcross, name: 'a stem along time', runs: 'svg[role=group]:has([data-part=stem])' }
]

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
