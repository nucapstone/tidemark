// @vitest-environment happy-dom
import { PAUSES }                             from '@tidemark/kit/drawing'
import { DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }                   from 'vitest'

import * as gauges                                      from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found                                       from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { GaugeGrouped }                                 from '../../../../../docs/.vitepress/theme/components/findings/gauge.tsx'
import { PASS, STATION }                                from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { cardRead, closingLine, hueRead, signed, test } from '../../../common/findings/page.ts'
import { optionsIn, pick }                              from '../../../common/harness/controls.ts'
import { after }                                        from '../../../common/harness/mounting.ts'

/**
 * Reads the number the figure leads with.
 */
const ledBy = (widget: VueWrapper): string => widget.find('[data-visual=gauge] [data-readout] .font-title').text()

/**
 * Reads the line naming how many passes the number leads with.
 */
const keptIn = (widget: VueWrapper): string => widget.find('[data-visual=gauge] p').text()

/**
 * Reads each group chip's name, beside whether it keeps its passes.
 */
const chipsOf = (widget: VueWrapper): [string, string][] =>
  widget.findAll('button[aria-pressed]')
    .map(chip => [chip.findAll('span')[1]!.text(), chip.attributes('aria-pressed')!])

/**
 * Points at `trace` on the time chart `chart` names, the levels first and the
 * residuals second, through the group around the last mark the chart draws
 * for it, SWOT's dot on the levels chart, which takes the pointer.
 */
async function pointAt(widget: VueWrapper, trace: found.Trace, chart: number): Promise<DOMWrapper<Element>> {
  const mark = new DOMWrapper(widget.findAll('svg[role=group]')[chart]!
    .findAll(`g[aria-label^="${found.passNamed(trace)},"]`)
    .at(-1)!.element.parentElement!)
  await mark.trigger('pointerenter')
  return mark
}

/**
 * The passes at the gauge the page opens on.
 */
const OPENED = gauges.tracedOf(found.OPENS_AT)

describe('one gauge pass by pass', () => {
  test('leads with the median of every pass at the gauge the page picks, '
     + 'each pass on all three charts', () => {
    const widget = mount(GaugeGrouped)
    expect(ledBy(widget)).toBe(found.centimeters(found.offsetOf(OPENED.passes), { signed: true }))
    expect(widget.findAll('svg[role=group] g[aria-label]')).toHaveLength(OPENED.passes.length * 4)
    expect(widget.findAll('details tbody tr')).toHaveLength(OPENED.passes.length)
  })

  test('moves to the gauge the page picks', async () => {
    const widget = mount(GaugeGrouped)
    const other  = gauges.TRACED.find(one => one.station !== found.OPENS_AT)!
    STATION.value = other.station
    await widget.vm.$nextTick()
    expect(widget.findAll('details tbody tr')).toHaveLength(other.passes.length)
  })

  test.for([
    ['way', ['North', 'South']],
    ['year', [...new Set(OPENED.passes.map(trace => trace.time.slice(0, 4)))].toSorted()]
  ] as const)('groups the passes by %s, one chip per group, every group kept', async ([key, names]) => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[['none', 'year', 'way'].indexOf(key)]!)
    expect(chipsOf(widget)).toStrictEqual(names.map(name => [name, 'true']))
  })

  test('drops a group from the passes the median reads and keeps it again on a second press', async () => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[2]!)
    const north  = found.keptOf(OPENED.passes.filter(trace => trace.northbound))
    const kept   = found.keptOf(OPENED.passes)
    await widget.findAll('button[aria-pressed]')[1]!.trigger('click')
    expect([keptIn(widget), chipsOf(widget)[1]]).toStrictEqual([
      expect.stringContaining(`Median of ${north.length} of ${kept.length} passes`),
      ['South', 'false']
    ])
    await widget.findAll('button[aria-pressed]')[1]!.trigger('click')
    expect(keptIn(widget)).toContain(`Median of ${kept.length} passes,`)
  })

  test('names no median where a reader drops both groups', async () => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[2]!)
    await widget.findAll('button[aria-pressed]')[0]!.trigger('click')
    await widget.findAll('button[aria-pressed]')[1]!.trigger('click')
    expect(keptIn(widget)).toBe('No pass kept')
  })
})

describe('one gauge’s screen', () => {
  test('draws each pass the screen sets aside as a cross on the three charts of SWOT '
     + 'and leaves it out of the median', async () => {
    const one    = gauges.TRACED.find(each => each.passes.some(trace => trace.screened))!
    STATION.value = one.station
    const widget = mount(GaugeGrouped)
    await widget.vm.$nextTick()
    const set    = one.passes.filter(trace => trace.screened)
    expect(widget.findAll('svg[role=group] [data-mark=screened]')).toHaveLength(set.length * 3)
    expect(ledBy(widget)).toBe(found.centimeters(found.median(found.keptOf(one.passes)), { signed: true }))
    expect(widget.findAll('details tbody tr').filter(row => row.text().endsWith('Set aside')))
      .toHaveLength(set.length)
  })
})

describe('one gauge’s picked pass', () => {
  test('picks the pass a reader presses, naming it at the pile’s foot', async () => {
    const widget = mount(GaugeGrouped)
    const trace  = OPENED.passes[0]!
    await widget.find(`g[aria-label^="${found.passNamed(trace)}"]`).trigger('click')
    expect(PASS.value).toBe(found.keyOf(trace))
    expect(widget.findAll('.border-t').at(-1)!.text()).toContain(`pass ${trace.pass}`)
  })

  test('leaves the median of the gauge’s passes, which stands for many, with no press', () => {
    const widget = mount(GaugeGrouped)
    const guides = widget.findAll('.dash-guide')
    expect(guides.length).toBeGreaterThan(0)
    expect(guides.filter(guide => guide.element.closest('[role=button], [data-pass], .cursor-pointer')))
      .toStrictEqual([])
  })

  test('moves each chart’s Tab stop to the first pass kept once a reader drops the group '
     + 'of the pass picked', async () => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[2]!)
    PASS.value   = found.keyOf(OPENED.passes.find(trace => trace.northbound)!)
    const first  = OPENED.passes.find(trace => !trace.northbound)!
    await widget.findAll('button[aria-pressed]')[0]!.trigger('click')
    const runs   = widget.findAll('svg[role=group]:has([data-pass])')
    expect(runs.map(run => run.findAll('[data-pass][tabindex="0"]').map(mark => mark.attributes('data-pass'))))
      .toStrictEqual(runs.map(() => [found.keyOf(first)]))
  })

  test('leaves no Tab stop and steps no pass once a reader drops every group', async () => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[2]!)
    await widget.findAll('button[aria-pressed]')[0]!.trigger('click')
    await widget.findAll('button[aria-pressed]')[1]!.trigger('click')
    const was    = PASS.value
    await widget.find('svg[role=group]:has([data-pass])').trigger('keydown', { key: 'ArrowRight' })
    expect([widget.findAll('[data-pass][tabindex="0"]'), PASS.value]).toStrictEqual([[], was])
  })

  test('names the pass the page picks at the pile’s foot', async () => {
    const widget = mount(GaugeGrouped)
    const trace  = OPENED.passes.at(-1)!
    PASS.value = found.keyOf(trace)
    await widget.vm.$nextTick()
    expect(widget.findAll('.border-t').at(-1)!.text())
      .toContain(`${found.dayOf(trace)} · pass ${trace.pass}`)
  })
})

describe('one gauge’s card', () => {
  test.for([['levels', 0], ['residuals', 1]] as const)('opens a card naming the pass a pointer rests on '
     + 'in the %s chart, with its numbers and no group of its own while the passes stand as one',
  async ([, chart]) => {
    const widget = mount(GaugeGrouped)
    const trace  = OPENED.passes[0]!
    await pointAt(widget, trace, chart)
    const day = (parts: Intl.DateTimeFormatOptions): string =>
      new Date(trace.time).toLocaleDateString('en-US', { timeZone: 'UTC', ...parts })
    expect(cardRead()).toStrictEqual({
      closing : closingLine(OPENED.usual, trace.residual, 'gauge’s offset'),
      tag     : `cycle ${trace.cycle} · pass ${trace.pass} · ${found.headingOf(trace)}bound`,
      title   : [day({ day: 'numeric' }), day({ month: 'long', year: 'numeric' }), day({ weekday: 'long' })]
        .join(' '),
      rows    : [
        ['SWOT', `${found.centimeters(trace.height)} ±${found.centimeters(trace.uncertainty)}`],
        ['Gauge', found.centimeters(trace.level)],
        ['SWOT − Gauge', signed(trace.residual)],
        ['Gauge’s offset', signed(OPENED.usual)],
        [found.anchorNamed(trace), signed(found.anchorOffsetOf(trace))]
      ]
    })
  })

  test('opens the card in the hue the charts draw the pass with, its band’s words in that hue’s '
     + 'text', async () => {
    const widget = mount(GaugeGrouped)
    await pointAt(widget, OPENED.passes[0]!, 0)
    expect([hueRead(), hueRead('--tm-card-word')])
      .toStrictEqual(['var(--tm-toronto-shown)', 'var(--tm-toronto-text, var(--tm-ink))'])
  })

  test('names the median of the pass’s own group where the passes group by way', async () => {
    const widget = mount(GaugeGrouped)
    await pick(optionsIn(widget)[2]!)
    const south  = OPENED.passes.filter(each => !each.northbound)
    await pointAt(widget, south[0]!, 1)
    expect(cardRead()!.rows[3]).toStrictEqual(['Median, South', signed(found.offsetOf(south))])
  })
})

describe('one gauge’s card, its parts', () => {
  test('sets the residual’s row in its hue and weight, over a hairline parting the measures from '
     + 'the offsets', async () => {
    const widget = mount(GaugeGrouped)
    await pointAt(widget, OPENED.passes[0]!, 0)
    const axis           = document.querySelector('[role=tooltip] dl')!
    const [term, figure] = [...axis.children].filter(part => part.classList.contains('font-600'))
    expect([term!.textContent, figure!.classList.contains('text-hue-text')])
      .toStrictEqual(['SWOT − Gauge', true])
    expect(axis.querySelector('.border-rule')!.nextElementSibling!.textContent).toBe('Gauge’s offset')
  })

  test('rises the card’s parts from its closing line up, each a step past the part below it', async () => {
    const widget = mount(GaugeGrouped)
    await pointAt(widget, OPENED.passes[0]!, 0)
    const parts  = [...document.querySelectorAll<HTMLElement>('[role=tooltip] > .swell-part')]
    expect(parts.map(part => part.style.getPropertyValue('--tm-swell-step')))
      .toStrictEqual(['3', '2', '1', '0'])
  })

  test('stands where the page’s dock seats it, as wide as its least width, its foot left open for '
     + 'the key', async () => {
    const widget = mount(GaugeGrouped)
    await pointAt(widget, OPENED.passes[0]!, 0)
    const card = document.querySelector<HTMLElement>('[role=tooltip]')!
    expect([card.style.width, card.style.paddingBottom]).toStrictEqual(['340px', '16px'])
  })
})

describe('one gauge’s card, as the pointer moves', () => {
  test('draws a line down both time charts at the pass a pointer rests on until its card '
     + 'closes', async () => {
    const widget = mount(GaugeGrouped)
    const mark   = await pointAt(widget, OPENED.passes[0]!, 1)
    const lines  = (): number => widget.findAll('[data-part=reached]').length
    expect(lines()).toBe(2)
    await mark.trigger('pointerleave')
    await after(PAUSES.swell)
    expect(lines()).toBe(0)
  })

  test('closes the card a swell’s pause after the pointer leaves the pass, which a press still '
     + 'picks', async () => {
    const widget = mount(GaugeGrouped)
    const trace  = OPENED.passes.at(-1)!
    const mark   = await pointAt(widget, trace, 0)
    await mark.trigger('pointerleave')
    await after(PAUSES.swell - PAUSES.beat)
    expect(cardRead()).not.toBeNull()
    await after(PAUSES.beat)
    expect(cardRead()).toBeNull()
    await mark.find('g').trigger('click')
    expect(PASS.value).toBe(found.keyOf(trace))
  })
})
