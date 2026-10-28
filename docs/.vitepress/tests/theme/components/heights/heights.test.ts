// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as pass                                      from '../../../../lib/shared/heights/pass.ts'
import { HEIGHTS }                                    from '../../../../lib/shared/heights/schemas.ts'
import { PassHeights }                                from '../../../../theme/components/heights/heights.ts'
import { optionsIn, pick, pickedIn, stateOf, stepOn } from '../../../common/harness/controls.ts'
import { after, test }                                from '../../../common/harness/mounting.ts'

/**
 * The readout's value under `term`.
 */
const readOf = (widget: VueWrapper, term: string): string =>
  widget.findAll('.tm-heights-readout > div').find(row => row.find('dt').text() === term)!.find('dd').text()

/**
 * Presses `key` on the slider named `label`, then waits for the widget to
 * reduce the pass again.
 */
async function stepped(widget: VueWrapper, label: string, key: string): Promise<void> {
  await stepOn(widget.get(`[role=slider][aria-label='${label}']`), key)
  await after(1000)
}

describe('the pass heights widget', () => {
  test('opens on the default settings, reading out the height of the usable samples', async () => {
    const widget = mount(PassHeights)
    await after(1000)
    const usable = pass.selected(pass.DEFAULTS).usable
    expect(readOf(widget, 'Height')).toBe(`${pass.median(usable.map(sample => sample.height)).toFixed(3)} m`)
    expect(readOf(widget, 'Kept')).toMatch(new RegExp(`^${usable.length} of ${usable.length} usable`, 'u'))
    expect(pickedIn(widget).text()).toBe('Median')
    expect(widget.findAll('[data-switch-root]').map(one => [one.text(), one.attributes('data-state')])).toStrictEqual(
      pass.SURFACES.map(surface => [
        surface.replaceAll('_', ' ').replace(/^./u, first => first.toUpperCase()),
        stateOf(pass.DEFAULTS.surfaces.includes(surface))
      ]))
  })

  test('draws the grid map and the scatter, a dropped sample outlined once the clipped reduction is picked', async () => {
    const widget = mount(PassHeights)
    await after(1000)
    expect(widget.findAll('.tm-heights-plate svg')).toHaveLength(2)
    expect(widget.findAll('.tm-heights-dropped')).toHaveLength(0)
    await pick(optionsIn(widget)[1]!)
    await after(1000)
    expect(widget.findAll('.tm-heights-dropped').length).toBeGreaterThan(0)
    expect(widget.find('.tm-heights-band').exists()).toBe(true)
  })

  test('narrows the samples as the radius steps down, and widens them as it steps up', async () => {
    const widget = mount(PassHeights)
    await after(1000)
    const before = readOf(widget, 'Kept')
    await stepped(widget, 'Radius', 'Home')
    expect(readOf(widget, 'Kept')).toMatch(/within 1\.00 km$/u)
    await stepped(widget, 'Radius', 'End')
    expect(readOf(widget, 'Kept')).toMatch(/within 10\.00 km$/u)
    expect(readOf(widget, 'Kept')).not.toBe(before)
  })

  test('gives no height once the fewest samples outnumber the usable ones', async () => {
    const widget = mount(PassHeights)
    await stepped(widget, 'Radius', 'Home')
    await widget.findAll('[role=switch]').filter(one => (one.element as HTMLInputElement).checked)
      .reduce(async (done, one) => { await done; await one.trigger('click') }, Promise.resolve())
    await after(1000)
    expect(widget.find('p.tm-heights-readout').text()).toMatch(/^No height, since 0 of the \d+ samples within 1\.00 km/u)
    expect(widget.findAll('.tm-heights-plate svg')).toHaveLength(1)
  })
})

describe('the height against distance', () => {
  test('draws each sample past the height scale as an arrow at its edge, and one row for the spread and each uncertainty', async () => {
    const widget = mount(PassHeights)
    await after(1000)
    const usable = pass.selected(pass.DEFAULTS).usable
    const height = pass.median(usable.map(sample => sample.height))
    const past   = usable.filter(sample => Math.abs(sample.height - height) > HEIGHTS.scatter.reach)
    expect(past.length).toBeGreaterThan(0)
    expect(widget.findAll('.tm-heights-beyond')).toHaveLength(past.length)
    expect(widget.findAll('.tm-heights-interval')).toHaveLength(4)
  })
})
