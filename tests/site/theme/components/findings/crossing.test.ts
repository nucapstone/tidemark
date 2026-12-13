// @vitest-environment happy-dom
import { PAUSES }                                  from '@tidemark/kit/drawing'
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }                        from 'vitest'

import { figure }        from '../../../../../docs/.vitepress/lib/shared/common/lengths.ts'
import * as gauges       from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found        from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { PassAcross }    from '../../../../../docs/.vitepress/theme/components/findings/crossing.tsx'
import { PASS, STATION } from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { cardRead, closingLine, filledHue, hueRead, signed, test } from '../../../common/findings/page.ts'
import { after }         from '../../../common/harness/mounting.ts'

/**
 * Mounts the figure on the gauge `station` and the pass `key`, as the page's
 * filter picks them.
 */
function mounted(station: string, key: string): VueWrapper {
  STATION.value = station
  PASS.value    = key
  return mount(PassAcross)
}

/**
 * Names a gauge's bar as a screen reader reads it, opening on the words
 * `drawn` the bar shows and naming the gauge in full after them where its
 * name is cut.
 */
const said = (trace: found.Trace, drawn: string): string => {
  const name  = found.namedOf(trace.station)
  const aside = trace.screened ? ', set aside by the screen' : ''
  return `${drawn}, ${signed(gauges.departureOf(trace))} from usual${aside}${drawn === name ? '' : `, ${name}`}`
}

/**
 * Finds the bar of the gauge `station` on `widget`.
 */
const barOf = (widget: VueWrapper, station: string): DOMWrapper<Element> => widget.findAll('[data-part=bar]')
  .find(bar => bar.attributes('aria-label')!.startsWith(found.namedOf(station)))!

/**
 * The pass of fewer than three gauges at the gauge the figures open on.
 */
const LONE = found.CROSSINGS
  .find(each => each.traces.length < 3 && each.traces.some(trace => trace.station === found.OPENS_AT))!

/**
 * The longest name a bar draws whole, where a longer one is cut.
 */
const WHOLE = 30

/**
 * The first crossing holding an anchor and a target whose names a bar draws
 * whole.
 */
const BOTH = gauges.CROSSED.find(each => [true, false].every(
  side => each.traces
    .filter(trace => found.namedOf(trace.station).length <= WHOLE)
    .some(trace => gauges.tracedOf(trace.station).where.anchor === side)
))!

/**
 * The first crossing holding a gauge whose name a bar cuts.
 */
const CUT = gauges.CROSSED.find(each => each.traces.some(trace => found.namedOf(trace.station).length > WHOLE))!

/**
 * The first crossing holding a gauge that sits exactly on its usual.
 */
const ON_USUAL = gauges.CROSSED.find(each => each.traces.some(trace => figure(gauges.departureOf(trace)) === '0.0'))!

/**
 * The words of `text` as axe's check of a label against its name splits
 * them, every run of characters that are neither letters nor digits a
 * break, set between spaces so one word never matches inside another.
 */
const wordsOf = (text: string): string =>
  ` ${text.toLowerCase().normalize('NFKD').replaceAll(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

describe('one pass across the gauges, its readout and its bars', () => {
  test('reads out the median of how far the gauges the screen keeps sit from their usual, '
     + 'and how many of them sit on its side', () => {
    const kept   = found.OPENS.traces.filter(trace => !trace.screened)
    const away   = found.median(kept.map(gauges.departureOf))
    const side   = kept.filter(trace => Math.sign(gauges.departureOf(trace)) === Math.sign(away))
    const widget = mounted(found.OPENS_AT, found.OPENS.key)
    const shown  = widget.find('[data-visual=crossing] [data-readout]').text()
    expect(shown).toMatch(/gauges (?:above|below) their usual$/u)
    expect(shown.startsWith(`${signed(away)}${side.length} of ${kept.length} gauges`)).toBe(true)
  })

  test('draws a gauge the screen sets aside in the quiet ink and leaves it out of the readout', () => {
    const crossing = gauges.CROSSED.find(each => each.traces.some(trace => trace.screened))!
    const widget   = mounted(crossing.traces[0]!.station, crossing.key)
    expect(widget.findAll('[data-part=bar] [data-mark=screened]'))
      .toHaveLength(crossing.traces.filter(trace => trace.screened).length)
    expect(widget.find('[data-visual=crossing] [data-readout]').text())
      .toContain(`of ${crossing.traces.filter(trace => !trace.screened).length} gauges`)
    expect(widget.findAll('details tbody tr').filter(row => row.findAll('td').at(-1)!.text() === 'Set aside'))
      .toHaveLength(crossing.traces.filter(trace => trace.screened).length)
    const kept  = crossing.traces.filter(trace => !trace.screened)
    const below = kept.filter(trace => gauges.departureOf(trace) < 0).length
    expect(widget.find('svg[role=img][aria-label$=" above"]').attributes('aria-label'))
      .toBe(`${below} gauges below their usual, ${kept.length - below} above`)
  })

  test('sorts its gauges from the furthest below their usual to the furthest above', () => {
    const sorted = found.OPENS.traces.toSorted((a, b) => gauges.departureOf(a) - gauges.departureOf(b))
    const widget = mounted(found.OPENS_AT, found.OPENS.key)
    const bars   = widget.findAll('[data-part=bar]')
    expect(bars.map(bar => bar.attributes('aria-label')))
      .toStrictEqual(sorted.map((trace, place) => said(trace, bars[place]!.find('text').text())))
  })

  test('names each bar opening on the words it draws, and a cut gauge in full', () => {
    const bars = mounted(CUT.traces[0]!.station, CUT.key).findAll('[data-part=bar]')
    const cut  = bars.filter(bar => bar.find('text').text().endsWith('…'))
    expect(cut.length).toBeGreaterThan(0)
    const names = CUT.traces.map(trace => found.namedOf(trace.station))
    expect([
      bars.filter(bar => !bar.attributes('aria-label')!.startsWith(bar.find('text').text())),
      cut.filter(bar => !names.some(name => bar.attributes('aria-label')!.endsWith(`, ${name}`)))
    ]).toStrictEqual([[], []])
  })
})

describe('one pass across the gauges, as a screen reader check reads its bars', () => {
  test('keeps the words each bar draws, its text joined with nothing between, within its name', () => {
    const bars = mounted(ON_USUAL.traces[0]!.station, ON_USUAL.key).findAll('[data-part=bar]')
    expect(bars.filter(bar => !wordsOf(bar.attributes('aria-label')!).includes(wordsOf(bar.element.textContent!))))
      .toStrictEqual([])
  })
})

describe('one pass across the gauges, leaning below and past its reach', () => {
  test('says how many gauges sit below their usual where the crossing leans below', () => {
    const crossing = gauges.CROSSED.find(each => gauges.leanOf(each) < 0)!
    const widget   = mounted(crossing.traces[0]!.station, crossing.key)
    expect(widget.find('[data-visual=crossing] [data-readout]').text()).toMatch(/gauges below their usual$/u)
  })

  test('holds a bar past its reach at the plot’s edge, its value marked toward the side it runs', () => {
    const crossing = gauges.CROSSED.find(each => each.traces.some(trace => gauges.departureOf(trace) > 40))!
    const widget   = mounted(crossing.traces[0]!.station, crossing.key)
    expect(widget.findAll('[data-part=bar] text').map(label => label.text())).toContainEqual(expect.stringMatching(/^› /u))
  })
})

describe('one pass across the gauges, pressed and along time', () => {
  test('picks the gauge a press on its bar names for the whole page', async () => {
    const widget = mounted(found.OPENS_AT, found.OPENS.key)
    const other  = found.OPENS.traces.find(trace => trace.station !== found.OPENS_AT)!
    await barOf(widget, other.station).trigger('click')
    expect([STATION.value, PASS.value]).toStrictEqual([other.station, found.OPENS.key])
  })

  test('opens the foot line on the gauge a pointer rests on, '
     + 'its usual and how far this pass sits from it', async () => {
    const widget = mounted(found.OPENS_AT, found.OPENS.key)
    const other  = found.OPENS.traces.find(trace => trace.station !== found.OPENS_AT)!
    const usual  = signed(gauges.tracedOf(other.station).usual)
    await barOf(widget, other.station).trigger('pointerenter')
    expect(widget.text()).toContain(`${found.namedOf(other.station)} · usual ${usual}`)
    expect(STATION.value).toBe(found.OPENS_AT)
  })

  test('draws every pass of three gauges or more along time as a stem no press picks', () => {
    const widget = mounted(found.OPENS_AT, found.OPENS.key)
    const at     = gauges.LEANS.findIndex(each => each.crossing === found.OPENS)
    expect(widget.findAll('[data-part=stem]')).toHaveLength(gauges.LEANS.length)
    expect(widget.findAll('svg[role=img] [role=button]')).toHaveLength(0)
    expect(widget.text()).toContain(`${at + 1} of ${gauges.LEANS.length}`)
  })

  test('shows the crossing of three gauges or more nearest a pass of fewer, holding its gauge', () => {
    const shown  = gauges.crossedOf(LONE, found.OPENS_AT)
    const widget = mounted(found.OPENS_AT, LONE.key)
    expect(widget.findAll('details tbody tr')).toHaveLength(shown.traces.length)
    expect(PASS.value).toBe(LONE.key)
    expect(shown.traces.map(trace => trace.station)).toContain(found.OPENS_AT)
  })
})

describe('one pass across the gauges, its card', () => {
  test.for([['anchor', true], ['target', false]] as const)('opens a card naming the gauge a pointer rests on '
     + 'as an %s, with its numbers', async ([kind, anchor]) => {
    const widget = mounted(BOTH.traces[0]!.station, BOTH.key)
    const trace  = BOTH.traces
      .filter(each => gauges.tracedOf(each.station).where.anchor === anchor)
      .find(each => barOf(widget, each.station))!
    await barOf(widget, trace.station).trigger('pointerenter')
    expect(cardRead()).toStrictEqual({
      closing : closingLine(found.offsetOf(BOTH.traces), trace.residual, 'median across the gauges'),
      tag     : kind,
      title   : found.namedOf(trace.station),
      rows    : [
        ['SWOT − Gauge', `${signed(trace.residual)} ±${found.centimeters(trace.uncertainty)}`],
        ['SWOT', found.centimeters(trace.height)],
        ['Gauge', found.centimeters(trace.level)],
        ['Median across the gauges', signed(found.offsetOf(BOTH.traces))],
        [found.anchorNamed(trace), signed(found.anchorOffsetOf(trace))]
      ]
    })
  })

  test.for([['kept', false], ['set aside', true]] as const)('opens the card on a gauge the screen keeps or '
     + 'sets aside in the hue of its bar, here %s', async ([, screened]) => {
    const crossing = gauges.CROSSED.find(each => each.traces.some(trace => trace.screened))!
    const widget   = mounted(crossing.traces[0]!.station, crossing.key)
    const trace    = crossing.traces
      .filter(each => each.screened === screened)
      .find(each => barOf(widget, each.station))!
    const bar      = barOf(widget, trace.station)
    await bar.trigger('pointerenter')
    const fill     = bar.find('rect[height="12"]').classes().find(name => name.startsWith('fill-'))!
    expect(hueRead()).toBe(filledHue(fill))
    expect(hueRead('--tm-hue-text')).not.toBe('')
  })

  test('holds the card a swell’s pause after the pointer leaves the gauge, then closes it', async () => {
    expect(PAUSES.swell).toBe(1300)
    const widget = mounted(found.OPENS_AT, found.OPENS.key)
    const bar    = barOf(widget, found.OPENS.traces[0]!.station)
    await bar.trigger('pointerenter')
    await bar.trigger('pointerleave')
    await after(PAUSES.swell - 1)
    expect(cardRead()).not.toBeNull()
    await after(1)
    expect(cardRead()).toBeNull()
  })
})
