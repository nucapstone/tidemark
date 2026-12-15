// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { nextTick }               from 'vue'

import { figure }     from '../../../../../docs/.vitepress/lib/shared/common/lengths.ts'
import * as datums    from '../../../../../docs/.vitepress/lib/shared/network/datums.ts'
import { TwoDatums }  from '../../../../../docs/.vitepress/theme/components/network/datums.tsx'
import { STATION }    from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import * as harness   from '../../../common/harness/mounting.ts'

const { test } = harness

const PORTLAND = datums.seaFor('NWLON_8418150')

/**
 * The top and the foot of the bar drawn in `hue`, in the drawing's pixels.
 */
function barOf(widget: VueWrapper, hue: string): [number, number] {
  const bar = widget.get(`rect.${hue}`)
  const top = Number(bar.attributes('y'))
  return [top, top + Number(bar.attributes('height'))]
}

/**
 * A still figure, as a reader who prefers reduced motion meets it, so the
 * switch lands the forecast on its new zero at once.
 */
async function still(): Promise<VueWrapper> {
  await harness.asking('reduce')
  return mount(TwoDatums)
}

describe('the two datums', () => {
  test('opens on the table of the gauge the filter picks, the forecast standing on NAVD 88', async () => {
    const widget = await still()
    expect(widget.get('svg[role=img]').attributes('aria-label'))
      .toMatch(/^Two tides at Portland on NAVD 88 at Day \d+, \d\d:\d\d, .* standing on NAVD 88 next to/u)
    expect(widget.text()).toContain(`${figure(PORTLAND.below, { places: 2 })} m`)
  })

  test('stands bar 1 the gap above the stack, and level with it once the switch takes the gap off', async () => {
    const widget = await still()
    const gap    = barOf(widget, 'stroke-cashmere-shown')
    expect(barOf(widget, 'stroke-apricot-shown')[1]).toBeCloseTo(gap[0], 0)
    await widget.get('[role=switch]').trigger('click')
    expect(barOf(widget, 'stroke-cashmere-shown')).toStrictEqual(gap)
    expect(barOf(widget, 'stroke-apricot-shown')[1]).toBeCloseTo(gap[1], 0)
    expect(widget.get('svg[role=img]').attributes('aria-label')).toContain('standing on mean lower low water')
  })

  test('reads the nearest table again once the filter picks another gauge', async () => {
    const widget = await still()
    const opened = STATION.value
    STATION.value = 'Greenstream_tide_ME_RKL'
    await nextTick()
    expect(widget.get('svg[role=img]').attributes('aria-label')).toMatch(/^Two tides at Bar Harbor /u)
    STATION.value = opened
  })

  test('folds every table’s offset and its year’s highest and lowest water beneath', async () => {
    const widget = await still()
    const rows   = widget.findAll('tbody tr').map(row => row.findAll('td').map(cell => cell.text()))
    expect(rows.map(row => row[0])).toStrictEqual(datums.TABLES.map(table => table.label))
    expect(rows.find(row => row[0] === 'Portland')!.slice(1)).toStrictEqual([
      `${figure(PORTLAND.below, { places: 2 })} m`,
      `${figure(PORTLAND.high, { places: 2, signed: true })} m`,
      `${figure(PORTLAND.low, { places: 2, signed: true })} m`
    ])
  })
})
