// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { PassAcross }  from '../../../../theme/components/findings/crossing.tsx'
import { ChangeJumps } from '../../../../theme/components/findings/jumps.tsx'
import { PassLanes }   from '../../../../theme/components/findings/lanes.tsx'
import { SpreadRings } from '../../../../theme/components/findings/rings.tsx'
import { STATION }     from '../../../../theme/components/findings/page.ts'
import { test }        from '../../../common/findings/page.ts'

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
