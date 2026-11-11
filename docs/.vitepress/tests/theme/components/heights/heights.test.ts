// @vitest-environment happy-dom
import { DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }               from 'vitest'
import { nextTick }                           from 'vue'

import * as pass                                      from '../../../../lib/shared/heights/pass.ts'
import { HEIGHTS }                                    from '../../../../lib/shared/heights/schemas.ts'
import { median }                                     from '../../../../lib/shared/heights/statistics.ts'
import { PassHeights }                                from '../../../../theme/components/heights/heights.tsx'
import { optionsIn, pick, pickedIn, stateOf, stepOn } from '../../../common/harness/controls.ts'
import { overfineOn, test }                           from '../../../common/harness/mounting.ts'

/**
 * The readout's value under `term`.
 */
const readOf = (widget: VueWrapper, term: string): string =>
  widget.findAll('dl > div').find(row => row.find('dt').text() === term)!.find('dd').text()

/**
 * Runs every timer the page has set, the widget's wait before it reduces the
 * pass again among them, then waits for the widget to draw what it reduced.
 */
async function reducing(): Promise<void> {
  vi.runOnlyPendingTimers()
  await nextTick()
}

/**
 * Presses `key` on the slider named `label`, then waits for the widget to
 * reduce the pass again.
 */
async function stepped(widget: VueWrapper, label: string, key: string): Promise<void> {
  await stepOn(widget.get(`[role=slider][aria-label='${label}']`), key)
  await reducing()
}

describe('the pass heights widget', () => {
  test('opens on the default settings, reading out the height of the usable samples', () => {
    const widget = mount(PassHeights)
    const usable = pass.selected(pass.DEFAULTS).usable
    expect(readOf(widget, 'Height')).toBe(`${median(usable.map(sample => sample.height)).toFixed(3)} m`)
    expect(readOf(widget, 'Kept')).toMatch(new RegExp(`^${usable.length} of ${usable.length} usable`, 'u'))
    expect(widget.find('dl[aria-live]').classes()).toContain('m-0')
    expect(pickedIn(widget).text()).toBe('Median')
    expect(widget.findAll('[data-switch-root]').map(one => [one.text(), one.attributes('data-state')])).toStrictEqual(
      pass.SURFACES.map(surface => [
        surface.replaceAll('_', ' ').replace(/^./u, first => first.toUpperCase()),
        stateOf(pass.DEFAULTS.surfaces.includes(surface))
      ]))
  })

  test('draws the grid map and the scatter, a dropped sample outlined once the clipped reduction is picked', async () => {
    const widget = mount(PassHeights)
    expect(widget.findAll('svg[aria-label]')).toHaveLength(2)
    expect(widget.findAll('[data-dropped]')).toHaveLength(0)
    await pick(optionsIn(widget)[1]!)
    await reducing()
    expect(widget.findAll('svg[aria-label]').map(drawing => drawing.find('[data-dropped]').exists()))
      .toStrictEqual([true, true])
    expect(widget.find('.veil-toronto-shown\\/16').exists()).toBe(true)
  })

  test(
      'narrows the samples as the radius steps down, '
    + 'and widens them as it steps up over continental water alone',
    async () => {
      const widget = mount(PassHeights)
      const before = readOf(widget, 'Kept')
      await stepped(widget, 'Coast distance', 'Home')
      await stepped(widget, 'Radius', 'Home')
      expect(readOf(widget, 'Kept')).toMatch(/within 1\.00 km$/u)
      const ocean = widget.findAll('[data-switch-root]').find(one => one.text() === 'Open ocean')!
      await ocean.get('[role=switch]').trigger('click')
      await stepped(widget, 'Radius', 'End')
      expect(readOf(widget, 'Kept')).toMatch(/within 10\.00 km$/u)
      expect(readOf(widget, 'Kept')).not.toBe(before)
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
    expect(widget.find('p[aria-live]').text()).toMatch(/^No height, since 0 of the \d+ samples within 1\.00 km/u)
    expect(widget.find('p[aria-live]').classes()).toContain('my-16')
    expect(widget.findAll('svg[aria-label]')).toHaveLength(1)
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

describe('the height against distance', () => {
  test('draws each sample past the height scale as an arrow at its edge, and one row for the spread and each uncertainty', () => {
    const widget = mount(PassHeights)
    const usable = pass.selected(pass.DEFAULTS).usable
    const height = median(usable.map(sample => sample.height))
    const past   = usable.filter(sample => Math.abs(sample.height - height) > HEIGHTS.scatter.reach)
    expect(past.length).toBeGreaterThan(0)
    expect(widget.findAll('path.fill-quiet')).toHaveLength(past.length)
    expect(widget.findAll('[data-interval]')).toHaveLength(4)
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(mount(PassHeights))).toStrictEqual([])
  })
})
