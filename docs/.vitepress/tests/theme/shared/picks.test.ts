// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { CycleSlots }         from '../../../theme/components/findings/cycles.tsx'
import { LooksKept }          from '../../../theme/components/findings/looks.tsx'
import { BrookAgainstHarbor } from '../../../theme/components/neighbors/brook.tsx'
import { TwoCauses }          from '../../../theme/components/neighbors/causes.tsx'
import { GaugeResiduals }     from '../../../theme/components/residuals/residuals.tsx'
import { PASS, STATION }      from '../../../theme/shared/picks.ts'
import { test }               from '../../common/findings/page.ts'

/**
 * Every figure beyond the offsets page drawing gauges a reader presses, under
 * the marks naming them.
 */
const FIGURES = [
  { figure: GaugeResiduals, marks: '[data-part=row]', name: 'a row of every gauge’s offset' },
  { figure: LooksKept, marks: 'svg[role=list] [data-station]', name: 'a row of the looks at each gauge' },
  { figure: CycleSlots, marks: '[data-slot] svg [data-station]', name: 'a dot on the strip of a cycle’s gauges' }
]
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

describe('the marks a press picks by', () => {
  test.for([
    ...FIGURES.map(({ figure, marks, name }) => ({ figure, name, picks: `${marks}[data-station]` })),
    ...READOUTS.map(({ figure, marks, name }) => ({ figure, name, picks: marks }))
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
