// @vitest-environment happy-dom
import { DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }               from 'vitest'
import { h }                                  from 'vue'

import { hourWide }   from '../../../../../docs/.vitepress/lib/shared/findings/paper.ts'
import * as predicted from '../../../../../docs/.vitepress/lib/shared/findings/predicted.ts'
import * as tides     from '../../../../../docs/.vitepress/lib/shared/findings/tides.ts'
import { NoaaCheck }  from '../../../../../docs/.vitepress/theme/components/findings/check.tsx'
import { wordsOf }    from '../../../common/findings/tides.ts'
import * as controls  from '../../../common/harness/controls.ts'
import * as harness   from '../../../common/harness/mounting.ts'

const { test } = harness

/**
 * Drags the paper of `widget` so its clock turns by `hours`.
 */
async function drag(widget: VueWrapper, hours: number): Promise<void> {
  const paper = widget.get('[role=slider]')
  const wide  = hourWide(Number(paper.attributes('width')))
  await paper.trigger('pointerdown', { button: 0, clientX: 0, pointerId: 1 })
  await paper.trigger('pointermove', { clientX: -hours * wide, pointerId: 1 })
}

/**
 * The constituents whose marks of `part` stand out while a reader reaches one.
 */
const keptIn = (widget: VueWrapper, part: string): string[] =>
  widget.findAll(`[data-part=${part}]`)
    .flatMap((mark, at) => mark.classes('opacity-20') ? [] : [tides.WAVES[at]!])

const motionIn = (widget: VueWrapper): DOMWrapper<Element> => widget.find('[aria-label=Motion]')

const readoutIn = (widget: VueWrapper): string => wordsOf(widget, 'readout')[0]!

const stationsIn = (widget: VueWrapper): DOMWrapper<Element> => widget.find('[aria-label="NOAA station"]')

describe('the check against NOAA', () => {
  test('opens on the first station, its largest miss over a lunar month beside its range', () => {
    const widget = mount(NoaaCheck)
    expect(widget.text()).toContain('Bar Harbor')
    expect(widget.text()).toContain('Largest miss ±11.6 mm')
    expect(widget.text()).toContain('4.7 m range')
    expect(readoutIn(widget)).toMatch(/^Day 3, 00:00 at Bar Harbor: the fit’s tide stands at −183\.5 cm, /u)
    expect(readoutIn(widget)).toContain(' 6.2 mm below NOAA’s.')
  })

  test('offers a stop for each station, down the coast, holding its largest miss', () => {
    const stops = controls.optionsIn(stationsIn(mount(NoaaCheck)))
    expect(stops.map(stop => stop.get('input').attributes('aria-label')))
      .toStrictEqual(['Eastport', 'Cutler Farris Wharf', 'Bar Harbor', 'Portland', 'Wells', 'Seavey Island']
        .map(name => `${name}, largest miss ${predicted.MONTHS[name]!.most.toFixed(0)} mm`))
  })

  test('reads out and redraws the station a reader picks', async () => {
    const widget = mount(NoaaCheck)
    const before = widget.get('[data-part=tide]').attributes('d')
    await controls.pick(controls.optionsIn(stationsIn(widget))[0]!)
    expect(readoutIn(widget)).toContain('at Eastport')
    expect(widget.text()).toContain('Largest miss ±18.4 mm')
    expect(widget.get('[data-part=tide]').attributes('d')).not.toBe(before)
  })

  test('sets a dial for each constituent over how far its fit stands from NOAA’s', async () => {
    const widget = mount(NoaaCheck)
    await controls.pick(controls.optionsIn(stationsIn(widget))[0]!)
    const dials = widget.findAll('figure')
    expect(dials.map(dial => dial.attributes('data-entry'))).toStrictEqual([...tides.WAVES])
    expect(dials[0]!.text()).toBe('M2+4.9 mm+0.3 min')
    expect(dials[1]!.text()).toBe('S2−6.5 mm+0.1 min')
  })
})

describe('the marks of the check against NOAA', () => {
  test('lights one constituent from its dial to its trace and its block at the pen', async () => {
    const widget = mount(NoaaCheck, { attachTo: document.body })
    expect(keptIn(widget, 'trace')).toStrictEqual([...tides.WAVES])
    await harness.focusing('[data-entry=N2]')
    expect(keptIn(widget, 'trace')).toStrictEqual(['N2'])
    expect(keptIn(widget, 'block')).toStrictEqual(['N2'])
    await new DOMWrapper(document.body).trigger('pointerdown')
    expect(keptIn(widget, 'trace')).toStrictEqual([...tides.WAVES])
  })

  test('folds what the page hands it shut as a table', () => {
    const widget = mount(NoaaCheck, { slots: { default: () => h('table', 'Every value') } })
    expect(widget.get('details table').text()).toBe('Every value')
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(harness.overfineOn(mount(NoaaCheck))).toStrictEqual([])
  })
})

describe('the clock of the check against NOAA', () => {
  test('turns two and a half hours a second until a reader holds it', async () => {
    const widget = mount(NoaaCheck)
    await widget.vm.$nextTick()
    harness.frames(1)
    await widget.vm.$nextTick()
    const turned = readoutIn(widget)
    expect(turned).toContain('Day 3, 02:2')
    await controls.pick(controls.optionsIn(motionIn(widget))[1]!)
    harness.frames(1)
    await widget.vm.$nextTick()
    expect(readoutIn(widget)).toBe(turned)
  })

  test('announces its readout only while it holds', async () => {
    const widget = mount(NoaaCheck)
    await widget.vm.$nextTick()
    expect(widget.get('[data-part=readout]').attributes('aria-live')).toBe('off')
    await harness.holding()
    expect(controls.pickedIn(motionIn(widget)).text()).toBe('Hold')
    expect(widget.get('[data-part=readout]').attributes('aria-live')).toBe('polite')
    await harness.holding(false)
    expect(controls.pickedIn(motionIn(widget)).text()).toBe('Play')
  })

  test('holds for a reader who prefers reduced motion', async () => {
    await harness.asking('reduce')
    const widget = mount(NoaaCheck)
    await widget.vm.$nextTick()
    expect(controls.pickedIn(motionIn(widget)).text()).toBe('Hold')
  })

  test('stops while the figure is off the screen', async () => {
    const see    = harness.seeing()
    const widget = mount(NoaaCheck)
    await see(false)
    harness.frames(1)
    await widget.vm.$nextTick()
    expect(readoutIn(widget)).toContain('Day 3, 00:00')
  })
})

describe('the paper of the check against NOAA', () => {
  test('holds and turns on by an hour as a reader steps the paper', async () => {
    const widget = mount(NoaaCheck)
    await widget.vm.$nextTick()
    await controls.stepOn(widget.get('[role=slider]'), 'ArrowRight')
    expect(readoutIn(widget)).toContain('Day 3, 01:00')
    expect(controls.pickedIn(motionIn(widget)).text()).toBe('Hold')
    expect(widget.get('[role=slider]').attributes('aria-valuetext')).toBe('Day 3, 01:00')
  })

  test.for([
    ['on as a drag pulls it left', 10.01, 'Day 3, 10:00'],
    ['back as a drag pulls it right', -2.99, 'Day 2, 21:00'],
    ['back no further than its first trace', -40, 'Day 2, 18:00']
  ] as const)('holds and turns %s', async ([, hours, read]) => {
    const widget = mount(NoaaCheck)
    await drag(widget, hours)
    expect(readoutIn(widget)).toContain(read)
    expect(controls.pickedIn(motionIn(widget)).text()).toBe('Hold')
  })

  test('reads out a tide standing above NOAA’s', async () => {
    const widget = mount(NoaaCheck)
    await drag(widget, 6.01)
    expect(readoutIn(widget)).toMatch(/^Day 3, 06:00 .* 1\.3 mm above NOAA’s\./u)
  })

  test('leaves out the words of a mark under the pen’s own', async () => {
    const widget = mount(NoaaCheck)
    const marked = () => widget.findAll('[role=slider] text').map(text => text.text())
    expect(marked()).toContain('NOW')
    expect(marked()).not.toContain('DAY 3')
    await drag(widget, 12.01)
    expect(marked()).toContain('DAY 3')
  })
})

describe('the layouts of the check against NOAA', () => {
  test('sets the stations down a tablet’s column and across a phone’s', async () => {
    const resize = harness.resizing()
    const widget = mount(NoaaCheck)
    await resize(688)
    expect(stationsIn(widget).attributes('style')).toContain('width: 176px')
    await resize(390)
    expect(stationsIn(widget).attributes('style')).toBe('height: 92px; width: 360px;')
  })

  test.for([
    [200, 270],
    [605, 575],
    [606, 176],
    [1129, 176],
    [1130, 204]
  ] as const)('sets the stations of a column %s pixels wide %s across', async ([width, across]) => {
    const resize = harness.resizing()
    const widget = mount(NoaaCheck)
    await resize(width)
    expect(stationsIn(widget).attributes('style')).toContain(`width: ${across}px`)
  })

  test('names every block and spells out the last band on a desktop’s column alone', async () => {
    const resize = harness.resizing()
    const widget = mount(NoaaCheck)
    await resize(688)
    expect(widget.text()).toContain('Fit − NOAA, mm')
    expect(widget.findAll('[data-part=block] text')).toStrictEqual([])
    await resize(1200)
    expect(widget.text()).toContain('Fit less NOAA, mm')
    expect(widget.findAll('[data-part=block] text').length).toBeGreaterThan(0)
    expect(stationsIn(widget).attributes('style')).toContain('width: 204px')
  })

  test('ties the station picked to its largest miss once the paper has been laid out', async () => {
    const resize = harness.resizing()
    const widget = mount(NoaaCheck)
    expect(widget.find('[data-part=tie]').exists()).toBe(false)
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(160)
    await resize(1200)
    await resize(688)
    expect(widget.find('[data-part=tie]').exists()).toBe(true)
  })
})
