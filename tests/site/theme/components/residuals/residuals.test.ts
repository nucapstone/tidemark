// @vitest-environment happy-dom
import { type DOMWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { centimeters }               from '../../../../../docs/.vitepress/lib/shared/common/lengths.ts'
import { TRACED }                    from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import { WIDGETS }                   from '../../../../../docs/.vitepress/lib/shared/identity/schemas.ts'
import * as residuals                from '../../../../../docs/.vitepress/lib/shared/residuals/residuals.ts'
import { GaugeResiduals }            from '../../../../../docs/.vitepress/theme/components/residuals/residuals.tsx'
import { COLUMNS }                   from '../../../../../docs/.vitepress/theme/shared/drawn.tsx'
import { optionsIn, pick, pickedIn } from '../../../common/harness/controls.ts'
import { resizing, test }            from '../../../common/harness/mounting.ts'

/**
 * The layout the figure takes before its column is measured, at the width it
 * takes then.
 */
const UNMEASURED = { ...residuals.TUNINGS.narrow, width: COLUMNS.wide }

/**
 * How much of a label's run each anchor sets before its `x`.
 */
const ANCHORED: Readonly<Record<string, number>> = { end: 1, middle: 0.5, start: 0 }

/**
 * Whether the catalog measures a NAVD 88 offset for the gauge.
 */
const offset = (gauge: residuals.Gauge): boolean => gauge.offset !== null

/**
 * The words in `text`, split at every character that is neither a letter nor
 * a digit.
 */
const wordsOf = (text: string): string[] => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * The words a row draws, its text content outside its `title` joined with
 * nothing between its nodes, as a page's text reads to a check of a control's
 * visible label.
 */
const drawnIn = (row: DOMWrapper<Element>): string[] =>
  wordsOf([...row.element.childNodes].filter(node => node.nodeName !== 'title').map(node => node.textContent).join(''))

describe('the residuals figure', () => {
  test('opens at ±100 cm, one row for each gauge under the anchors and the targets', () => {
    const widget = mount(GaugeResiduals)
    expect(pickedIn(widget).text()).toBe('±100 cm')
    expect(widget.findAll('[data-part=section]').map(section => section.text())).toStrictEqual(['Anchors', 'Targets'])
    expect(widget.findAll('[data-part=row]')).toHaveLength(residuals.GAUGES.length)
  })

  test('names each section above the hairline that opens it, the targets set apart from the anchors', () => {
    const widget   = mount(GaugeResiduals)
    const labels   = widget.findAll('[data-part=section]').map(label => Number(label.attributes('y')))
    const dividers = widget.findAll('[data-part=divider]').map(line => Number(/^M[\d.]+ ([\d.]+)/u.exec(line.attributes('d')!)![1]))
    expect(labels.filter((label, index) => label >= dividers[index]!)).toStrictEqual([])
    expect(labels[1]! - labels[0]!).toBeGreaterThan(residuals.TUNINGS.wide.heading + residuals.TUNINGS.wide.parted)
  })

  test('marks a gauge the lab rates other than high hollow, and an uncertain anchor\'s offset', () => {
    const widget = mount(GaugeResiduals)
    const scale  = residuals.scaleOf(residuals.OPENS, UNMEASURED)
    const shown  = residuals.GAUGES.filter(gauge => !scale.past(gauge.median))
    expect(widget.findAll('[data-part=hollow]')).toHaveLength(shown.filter(gauge => gauge.tier !== 'high').length)
    expect(widget.findAll('[data-part=offset]')).toHaveLength(residuals.GAUGES.filter(gauge => gauge.uncertain).length)
  })

  test('names an uncertain anchor\'s median, spread, passes, and offset to a screen reader', () => {
    const widget = mount(GaugeResiduals)
    const saco   = residuals.GAUGES.find(gauge => gauge.uncertain)!
    expect(widget.find(`[aria-label^="${saco.label},"]`).attributes('aria-label')).toContain(
      `NAVD 88 offset ±${centimeters(saco.offset!)}.`)
  })

  test('sets the tier word beside a lower quality gauge', () => {
    const widget = mount(GaugeResiduals)
    const lower  = residuals.GAUGES.find(gauge => gauge.tier === 'lower')!
    expect(widget.find(`[aria-label^="${lower.label},"]`).findAll('[data-part=label]').map(label => label.text()))
      .toContain('lower quality')
  })

  test('draws an arrow for each median and each offset\'s end past the axis, and none once the axis reaches them all', async () => {
    const widget = mount(GaugeResiduals)
    const scale  = residuals.scaleOf('25', UNMEASURED)
    await pick(optionsIn(widget)[0]!)
    expect(widget.findAll('[data-part=past]'))
      .toHaveLength(residuals.GAUGES.filter(gauge => scale.past(gauge.median)).length
        + residuals.GAUGES.flatMap(gauge => residuals.cutsOf(gauge, scale)).length)
    await pick(optionsIn(widget).at(-1)!)
    expect(widget.findAll('[data-part=past]')).toHaveLength(0)
  })
})

describe('the residuals figure\'s table and key', () => {
  test('folds every gauge\'s numbers shut beneath the figure as a table', () => {
    const widget = mount(GaugeResiduals)
    const gauges = residuals.sectionsOf().flatMap(section => section.gauges)
    const rows   = widget.findAll('details tbody tr').map(row => row.findAll('td').map(cell => cell.text()))
    expect(widget.find('details summary').text()).toBe('Every value as a table')
    expect(rows.map(cells => cells.slice(0, -1))).toStrictEqual(gauges.map(gauge => [
      gauge.label,
      residuals.kindOf(gauge),
      centimeters(gauge.median, { signed: true }),
      centimeters(gauge.mad),
      String(gauge.passes)
    ]))
    expect(rows.filter((_, at) => offset(gauges[at]!)).map(cells => cells.at(-1)))
      .toStrictEqual(gauges.filter(offset).map(gauge => `±${centimeters(gauge.offset!)}`))
    expect(rows.filter((_, at) => !offset(gauges[at]!)).map(cells => cells.at(-1)))
      .toStrictEqual(gauges.filter(gauge => !offset(gauge)).map(() => ''))
  })

  test('names each of the figure\'s marks in its key', () => {
    const widget = mount(GaugeResiduals)
    expect(widget.find('[aria-label="What each mark stands for"]').findAll('[role=listitem]').map(mark => mark.text()))
      .toStrictEqual(['Median, rated high', 'Median, lower quality or pending', 'Median absolute deviation', 'NAVD 88 offset', 'Past the axis'])
  })
})

/**
 * A mono label's words beside where its box starts and ends across the
 * drawing, from its anchor and its words at the size and the tracking its
 * classes set, since the mono face sets every letter one width.
 */
function boxOf(label: DOMWrapper<Element>): readonly [string, number, number] {
  const classes  = label.classes().join(' ')
  const size     = Number(/\btext-(\d+)\b/u.exec(classes)![1])
  const tracking = Number(/\btracking-([\d.]+)\b/u.exec(classes)![1])
  const wide     = label.text().length * size * (WIDGETS.title.chip.glyph + tracking)
  const x        = Number(label.attributes('x'))
  const from     = x - wide * ANCHORED[label.attributes('text-anchor') ?? 'start']!
  return [label.text(), from, from + wide]
}

describe('the residuals figure at the column\'s width', () => {
  test.each(residuals.AXES.flatMap(axis => [340, 686].map(across => [across, axis] as const)))(
    'keeps every mono label inside a %i pixel plate at the %s reach', async (across, axis) => {
      const resize = resizing()
      const widget = mount(GaugeResiduals, { attachTo: document.body })
      await resize(across)
      await pick(optionsIn(widget)[residuals.AXES.indexOf(axis)]!)
      const boxes = widget.findAll('svg[role=list] text').filter(label => label.classes('font-numerals'))
        .map(label => boxOf(label))
      expect(boxes.length).toBeGreaterThan(0)
      expect(boxes).toStrictEqual(boxes.map(([said, from, to]) => [said, Math.max(from, 0), Math.min(to, across)]))
    })

  const { narrow, wide } = residuals.TUNINGS
  const stacked = { anchor: undefined, below: narrow.worded, x: narrow.inset }
  const rated   = residuals.GAUGES.find(gauge => gauge.tier === 'lower')!
  const beside  = { anchor: undefined, below: residuals.linesOf(rated).length * wide.lined, x: wide.inset }

  test.each([
    [342, 'narrow', 268, stacked],
    [395, 'narrow', 321, stacked],
    [396, 'wide', 170, beside],
    [688, 'wide', 462, beside],
    [776, 'wide', 550, beside]
  ] as const)('draws a %i pixel column at its own width in the %s layout, its plot %i pixels across, the words beside a name set where it sets them', async (across, _, plot, words) => {
    const resize = resizing()
    const widget = mount(GaugeResiduals, { attachTo: document.body })
    const lower  = widget.find(`[aria-label^="${residuals.GAUGES.find(gauge => gauge.tier === 'lower')!.label},"]`)
    await resize(across)
    const [name, label] = [lower.find('text'), lower.find('[data-part=label]')]
    const [from, to]    = [centimeters(-100, { trimmed: true }), centimeters(100, { trimmed: true })]
      .map(said => Number(widget.findAll('svg[role=list] > text').find(tick => tick.text() === said)!.attributes('x')))
    expect(widget.find('svg[role=list]').attributes('viewBox')).toMatch(new RegExp(`^0 0 ${across} `, 'u'))
    expect(widget.findAll('[data-part=row]')).toHaveLength(residuals.GAUGES.length)
    expect({
      anchor : label.attributes('text-anchor'),
      below  : Number(label.attributes('y')) - Number(name.attributes('y')),
      plot   : to! - from!,
      x      : Number(label.attributes('x'))
    }).toStrictEqual({ ...words, plot })
  })
})

describe('the names the residuals figure\'s rows read out', () => {
  test.each([342, 688])('opens the name each row of a %i pixel column reads out on the words it draws, in its order', async across => {
    const resize = resizing()
    const widget = mount(GaugeResiduals, { attachTo: document.body })
    await resize(across)
    const rows = widget.findAll('[data-part=row]').map(row => [drawnIn(row), wordsOf(row.attributes('aria-label')!)] as const)
    expect(rows.map(([drawn, named]) => named.slice(0, drawn.length))).toStrictEqual(rows.map(([drawn]) => drawn))
  })
})

describe('the gauges the residuals figure names', () => {
  test('names on its rows only the gauges a pass crosses, the gauges the page’s filter draws', () => {
    const named = mount(GaugeResiduals).findAll('[data-part=row]').map(row => row.attributes('data-station')!)
    expect([named.length > 0, named.filter(one => !TRACED.some(traced => traced.station === one))])
      .toStrictEqual([true, []])
  })
})
