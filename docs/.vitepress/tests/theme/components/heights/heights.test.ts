// @vitest-environment happy-dom
import { DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }               from 'vitest'
import { nextTick }                           from 'vue'

import { PACE }                                      from '../../../../lib/shared/heights/pace.ts'
import * as pass                                      from '../../../../lib/shared/heights/pass.ts'
import { HEIGHTS }                                    from '../../../../lib/shared/heights/schemas.ts'
import { median }                                     from '../../../../lib/shared/heights/statistics.ts'
import { PassHeights }                                from '../../../../theme/components/heights/heights.tsx'
import { optionsIn, pick, pickedIn, stateOf, stepOn } from '../../../common/harness/controls.ts'
import { FRAME, after, overfineOn, test }             from '../../../common/harness/mounting.ts'

/**
 * The readout's figure, then the words beneath it.
 */
const readOf = (widget: VueWrapper): string[] => widget.get('[aria-live]').findAll('p').map(line => line.text())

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
    expect(readOf(widget)).toStrictEqual([
      `${median(usable.map(sample => sample.height)).toFixed(3).replace('-', '−')} m`,
      `The median above the ellipsoid of ${usable.length} usable, ${pass.selected(pass.DEFAULTS).within.length} within 5.00 km`
    ])
    expect(pickedIn(widget).text()).toBe('Median')
    expect(widget.findAll('[data-switch-root]').map(one => [one.text(), one.attributes('data-state')])).toStrictEqual(
      pass.SURFACES.map(surface => [
        surface.replaceAll('_', ' ').replace(/^./u, first => first.toUpperCase()),
        stateOf(pass.DEFAULTS.surfaces.includes(surface))
      ]))
  })

  test('draws one drawing, each bead the clipping drops falling out of its bin once the clipped reduction is picked', async () => {
    const widget = mount(PassHeights)
    expect(widget.findAll('svg[aria-label]')).toHaveLength(1)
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
      await stepped(widget, 'Coast distance', 'Home')
      await stepped(widget, 'Radius', 'Home')
      expect(readOf(widget)[1]).toMatch(/within 1\.00 km$/u)
      const ocean = widget.findAll('[data-switch-root]').find(one => one.text() === 'Open ocean')!
      await ocean.get('[role=switch]').trigger('click')
      await stepped(widget, 'Radius', 'End')
      expect(readOf(widget)[1]).toMatch(/within 10\.00 km$/u)
      expect(readOf(widget)[1]).not.toBe(before)
    }
  )
})

describe('the motion of a change', () => {
  test('sets a wait on each cell a change takes away, and on nothing it leaves', async () => {
    const widget = mount(PassHeights)
    const waits  = (): number[] => widget.findAll('path.pass-cell')
      .map(cell => (cell.element as SVGElement).style.transitionDelay).filter(Boolean).map(Number.parseFloat)
    expect(waits()).toStrictEqual([])
    await stepped(widget, 'Radius', 'ArrowLeft')
    const changed = pass.selected(pass.DEFAULTS).within.length
      - pass.selected({ ...pass.DEFAULTS, radius: pass.DEFAULTS.radius - HEIGHTS.settings.radius.step }).within.length
    expect(waits()).toHaveLength(changed)
    expect(Math.max(...waits())).toBeLessThanOrEqual(PACE.ring * 1000)
  })
})

describe('a pass without a height', () => {
  test('gives no height once the fewest samples outnumber the usable ones', async () => {
    const widget = mount(PassHeights)
    await stepped(widget, 'Radius', 'Home')
    await widget.findAll('[role=switch]').filter(one => (one.element as HTMLInputElement).checked)
      .reduce(async (done, one) => { await done; await one.trigger('click') }, Promise.resolve())
    await reducing()
    const [figure, words] = readOf(widget)
    expect(figure).toBe('No height')
    expect(words).toMatch(/^0 of the \d+ within 1\.00 km meet every condition/u)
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

describe('the bins', () => {
  test('names the count past the bins on either side, and draws one row for the spread and each uncertainty', () => {
    const widget = mount(PassHeights)
    const usable = pass.selected(pass.DEFAULTS).usable
    const height = median(usable.map(sample => sample.height))
    const off    = usable.map(sample => Math.round((sample.height - height) / 0.01))
    const [below, above] = [off.filter(bin => bin < -HEIGHTS.figure.reach).length, off.filter(bin => bin > HEIGHTS.figure.reach).length]
    expect(below * above).toBeGreaterThan(0)
    expect(widget.text()).toContain(`◂ ${below} below`)
    expect(widget.text()).toContain(`${above} above ▸`)
    expect(widget.findAll('circle.pass-bead:not([data-state])')).toHaveLength(usable.length - below - above)
    expect(widget.findAll('[data-interval]')).toHaveLength(4)
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(mount(PassHeights))).toStrictEqual([])
  })
})

describe('the readout’s figure', () => {
  test.override({ frame: 'clocked' })

  test('glides to the clipped height, held busy for a screen reader until it lands', async () => {
    const widget = mount(PassHeights)
    const busy   = (): string | undefined => widget.get('[aria-live]').attributes('aria-busy')
    await pick(optionsIn(widget)[1]!)
    await reducing()
    await after(PACE.clip * 500)
    const midway = busy()
    await after(PACE.clip * 1000 + FRAME)
    const height = pass.reductionOf({ ...pass.DEFAULTS, reduction: 'clipped' }).height
    expect([midway, busy(), readOf(widget)[0]]).toStrictEqual(['true', 'false', `${height.toFixed(3).replace('-', '−')} m`])
  })
})
