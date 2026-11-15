// @vitest-environment happy-dom
import { DOMWrapper, mount }    from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as pass                                    from '../../../../lib/shared/heights/pass.ts'
import { HEIGHTS }                                  from '../../../../lib/shared/heights/schemas.ts'
import { median }                                   from '../../../../lib/shared/heights/statistics.ts'
import { PassHeights }                              from '../../../../theme/components/heights/heights.tsx'
import { SURFACE }                                  from '../../../../theme/components/heights/parts.ts'
import { optionsIn, pick, pickedIn, stateOf }       from '../../../common/harness/controls.ts'
import { test }                                     from '../../../common/harness/mounting.ts'
import { describedOf, meters, readOf, reducing, stepped } from '../../../common/heights/reading.ts'

describe('the pass heights widget on opening', () => {
  test('reads out the height of the usable samples and its bootstrap', () => {
    const usable = pass.selected(pass.DEFAULTS).usable
    expect(readOf(mount(PassHeights))).toStrictEqual([
      meters(median(usable.map(sample => sample.height))),
      `±${pass.centimeters(pass.reductionOf(pass.DEFAULTS).bootstrap)}`
    ])
  })

  test('describes the default radius', () => {
    expect(describedOf(mount(PassHeights))).toContain('within 5.00 km')
  })

  test('picks the median', () => {
    expect(pickedIn(mount(PassHeights)).text()).toBe('Median')
  })

  test('switches each surface as the defaults hold it', () => {
    expect(mount(PassHeights).findAll('[data-switch-root]').map(one => [one.text(), one.attributes('data-state')])).toStrictEqual(
      Object.entries(SURFACE).map(([surface, { named }]) => [named, stateOf(pass.DEFAULTS.surfaces.includes(surface))]))
  })
})

describe('the pass heights widget', () => {
  test('draws one drawing', () => {
    expect(mount(PassHeights).findAll('svg[aria-label]')).toHaveLength(1)
  })

  test('drops each bead the clipping drops out of its bin once the clipped reduction is picked', async () => {
    const widget = mount(PassHeights)
    expect(widget.findAll('circle[data-state=out]')).toHaveLength(0)
    expect(widget.get('g.opacity-0').attributes('data-shown')).toBeUndefined()
    await pick(optionsIn(widget)[1]!)
    await reducing()
    expect(widget.findAll('circle[data-state=out]').length).toBeGreaterThan(0)
    expect(widget.findAll('path[data-state=clip]').length).toBeGreaterThan(0)
    expect(widget.get('g.opacity-0').attributes('data-shown')).toBe('')
  })

  test(
      'narrows the samples as the radius steps down, '
    + 'and widens them as it steps up over continental water alone',
    async () => {
      const widget = mount(PassHeights)
      const before = readOf(widget)[1]
      await stepped(widget, 'From coast', 'Home')
      await stepped(widget, 'Radius', 'Home')
      expect(describedOf(widget)).toContain('within 1.00 km')
      const ocean = widget.findAll('[data-switch-root]').find(one => one.text() === SURFACE.open_ocean!.named)!
      await ocean.get('[role=switch]').trigger('click')
      await stepped(widget, 'Radius', 'End')
      expect(describedOf(widget)).toContain('within 10.00 km')
      expect(readOf(widget)[1]).not.toBe(before)
    }
  )
})

describe('a pass without a height', () => {
  test('gives no height once the fewest samples outnumber the usable ones', async () => {
    const widget = mount(PassHeights)
    await stepped(widget, 'Radius', 'Home')
    await widget.findAll('[role=switch]').filter(one => (one.element as HTMLInputElement).checked)
      .reduce(async (done, one) => { await done; await one.trigger('click') }, Promise.resolve())
    await reducing()
    expect(readOf(widget)).toStrictEqual(['No height', ''])
    expect(widget.findAll('[data-interval]')).toHaveLength(0)
    expect(new Set(widget.findAll('circle.pass-bead').map(bead => bead.attributes('data-state')))).toStrictEqual(new Set(['cell']))
  })
})

describe('a setting’s track', () => {
  test('sets a setting where a press lands along its track, at the nearest of its steps', async () => {
    const widget     = mount(PassHeights)
    const slider     = widget.get("[role=slider][aria-label='Radius']")
    const track      = slider.element.parentElement!
    const [min, max] = ['aria-valuemin', 'aria-valuemax'].map(name => Number(slider.attributes(name)))
    const { step }   = HEIGHTS.settings.radius
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 200, x: 50 }))
    await new DOMWrapper(track).trigger('pointerdown', { button: 0, clientX: 100, pointerId: 1 })
    expect(Number(slider.attributes('aria-valuenow'))).toBe(Math.round((min! + (max! - min!) / 4) / step) * step)
  })
})

describe('the reduction the widget reads', () => {
  test('makes on opening the reduction `pass.reductionOf` holds for its defaults', () => {
    pass.reductionOf.delete(pass.DEFAULTS)
    mount(PassHeights)
    expect(pass.reductionOf.cache.has(pass.reductionOf.generateKey(pass.DEFAULTS))).toBe(true)
  })
})
