// @vitest-environment happy-dom
import { PAUSES }                 from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { GaugePicker }         from '../../../../../docs/.vitepress/theme/components/findings/map.tsx'
import { TRACING }             from '../../../../../docs/.vitepress/theme/components/findings/plate.tsx'
import { platedOf }            from '../../../../../docs/.vitepress/theme/components/findings/spots.ts'
import { after, facing, test } from '../../../common/harness/mounting.ts'

/**
 * The map's width in pixels, and the gauges it draws at that width.
 */
const WIDTH = 360
const { spots } = platedOf(WIDTH, Math.round(WIDTH * 0.64))

/**
 * Mounts the map with the first gauge picked, its faces loaded.
 */
function mounted(): VueWrapper {
  void facing()
  return mount(GaugePicker, { attachTo: document.body, props: { picked: spots[0]!.station, width: WIDTH } })
}

/**
 * Reads the name the gauge map gives the gauge `station`.
 */
const nameOf = (station: string): string => TRACING.gauges.find(one => one.station === station)!.name

/**
 * Reads the stations the map emitted as picked, in order.
 */
const pickedBy = (widget: VueWrapper): string[] =>
  (widget.emitted('update:picked') ?? []).map(([station]) => station as string)

describe('the gauge map under a pointer', () => {
  test('picks the gauge a press lands on', async () => {
    const widget = mounted()
    const spot   = spots.at(-1)!
    await widget.get('[data-map]').trigger('click', { clientX: spot.x, clientY: spot.y })
    expect(pickedBy(widget)).toEqual([spot.station])
  })

  test('picks nothing where a press lands far from every gauge', async () => {
    const widget = mounted()
    await widget.get('[data-map]').trigger('click', { clientX: -400, clientY: -400 })
    expect(pickedBy(widget)).toEqual([])
  })

  test('names a gauge the pointer rests near, and drops the name once it leaves', async () => {
    const widget = mounted()
    const map    = widget.get('[data-map]')
    const spot   = spots.at(-1)!
    await map.trigger('pointerenter')
    await map.trigger('pointermove', { clientX: spot.x, clientY: spot.y })
    expect(widget.find('[data-name=ghost]').text()).toContain(spot.head)
    await map.trigger('pointermove', { clientX: -400, clientY: -400 })
    await map.trigger('pointerleave')
    await after(PAUSES.reach)
    expect(widget.find('[data-name=ghost]').exists()).toBe(false)
    expect(pickedBy(widget)).toEqual([])
  })

  test('names no second gauge while the pointer rests on the picked one', async () => {
    const widget = mounted()
    const map    = widget.get('[data-map]')
    await map.trigger('pointermove', { clientX: spots[0]!.x, clientY: spots[0]!.y })
    expect(widget.find('[data-name=ghost]').exists()).toBe(false)
  })
})

describe('the gauge map’s accessible name', () => {
  test('names the picked gauge, and the next one once the pick moves', async () => {
    const widget = mounted()
    const label  = (): string => widget.get('[data-map]').attributes('aria-label')!
    const first  = label()
    await widget.setProps({ picked: spots.at(-1)!.station })
    expect([first.includes(nameOf(spots[0]!.station)), label().includes(nameOf(spots.at(-1)!.station))])
      .toStrictEqual([true, true])
  })
})
