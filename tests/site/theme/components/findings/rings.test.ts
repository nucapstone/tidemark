// @vitest-environment happy-dom
import { PAUSES }                 from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { MOVED, outgrows }    from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import { ringsOf, verdictOf } from '../../../../../docs/.vitepress/theme/components/findings/ringed.tsx'
import { SpreadRings }        from '../../../../../docs/.vitepress/theme/components/findings/rings.tsx'
import { STATION }            from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { test }               from '../../../common/findings/page.ts'
import { after, resizing }    from '../../../common/harness/mounting.ts'

/**
 * The gauge's mark on the map, by its station.
 */
const markOf = (widget: VueWrapper, station: string) => widget.get(`[data-part=gauge][data-station="${station}"]`)

/**
 * The name the readout shows, and whether the halo stands lit.
 */
const shownIn = (widget: VueWrapper): [string, boolean] =>
  [widget.get('[data-readout] .font-title').text(), widget.get('[data-halo]').attributes('style')!.includes('opacity: 1')]

/**
 * A gauge whose datum reaches past its ring, one whose datum sits inside
 * it, one the screen leaves still, and one the screen moves.
 */
const PAST   = MOVED.find(outgrows)!
const INSIDE = MOVED.find(one => one.datum !== null && !outgrows(one))!
const STILL  = MOVED.find(one => one.datum === null && Math.abs(one.move) < 0.05)!
const MOVING = MOVED.find(one => one.datum === null && Math.abs(one.move) >= 0.05)!

/**
 * Every map the figure lays out, the wide layout at its scale and the narrow
 * one at its own.
 */
const LAYOUTS = [
  { height: 421, name: 'wide', scale: 658 / 120, width: 658 },
  { height: 297, name: 'narrow', scale: 330 / 90, width: 330 }
]

describe('the gauges’ rings on the coast', () => {
  test('draws a ring for every gauge holding a pass, and a row for each in its table', () => {
    const widget = mount(SpreadRings)
    expect([widget.findAll('[data-part=gauge]').length, widget.findAll('[data-visual=rings] details tbody tr').length])
      .toStrictEqual([MOVED.length, MOVED.length])
  })

  test.for(LAYOUTS)('sets each move inside its ring at the $name layout, and only an outgrowing datum past it', ({ height, scale, width }) => {
    const { rings } = ringsOf(width, height, scale)
    expect(rings.map(one => [one.moved.station, one.dot <= one.ring, one.datum > one.ring]))
      .toStrictEqual(MOVED.map(one => [one.station, true, outgrows(one)]))
  })

  test('names the size of each datum reaching past its ring, and of no other', () => {
    const widget = mount(SpreadRings)
    expect(widget.findAll('[data-datum] text').map(text => text.text()))
      .toStrictEqual(MOVED.filter(outgrows).map(one => `Datum ±${Math.round(one.datum!)} cm`))
  })
})

describe('the readout beneath the map', () => {
  test.for([
    { gauge: PAST, says: 'times past it.' },
    { gauge: INSIDE, says: 'sits inside it too.' },
    { gauge: STILL, says: 'leaves the median where it stands, inside the ring.' },
    { gauge: MOVING, says: '% of the spread, inside the ring.' }
  ])('compares the move and the datum at $gauge.name with its spread', ({ gauge, says }) => {
    const one = ringsOf(658, 421, 658 / 120).rings.find(each => each.moved.station === gauge.station)!
    expect(verdictOf(one).endsWith(says)).toBe(true)
  })

  test('lights a gauge the pointer rests on after the hold pause, and lets it go after the reach pause', async () => {
    const widget = mount(SpreadRings)
    await markOf(widget, PAST.station).trigger('focus')
    const before = shownIn(widget)
    await after(PAUSES.hold)
    const lit   = shownIn(widget)
    const faint = widget.findAll('[data-part=gauge].opacity-35').length
    await markOf(widget, PAST.station).trigger('blur')
    await after(PAUSES.reach)
    await after(PAUSES.hold)
    expect([before, lit, faint, shownIn(widget)]).toStrictEqual([
      [MOVED.find(one => one.station === STATION.value)!.name, false], [PAST.name, true], MOVED.length - 1,
      [MOVED.find(one => one.station === STATION.value)!.name, false]
    ])
  })

  test.for([{ layout: 'wide', window: 1280 }, { layout: 'narrow', window: 390 }])('keeps the readout at one height whatever the gauge at the $layout layout', async ({ window }) => {
    const resize = resizing()
    const widget = mount(SpreadRings)
    await resize(window)
    const opened = widget.get('[data-readout]').attributes('style')
    await markOf(widget, PAST.station).trigger('click')
    expect([STATION.value, widget.get('[data-readout]').attributes('style')]).toStrictEqual([PAST.station, opened])
  })
})

describe('the map under a pointer', () => {
  test('lights the gauge the pointer reaches on the map, and lets it go once the pointer moves off every gauge or leaves', async () => {
    const widget = mount(SpreadRings)
    const map    = widget.get('svg[role=group]')
    const { height, scale, width } = LAYOUTS[0]!
    const { spot } = ringsOf(width, height, scale).rings.find(one => one.moved.station === PAST.station)!
    map.element.getBoundingClientRect = () => DOMRect.fromRect({ height, width, x: 0, y: 0 })
    const settled = async (): Promise<[string, boolean]> => { await after(PAUSES.reach); await after(PAUSES.hold); return shownIn(widget) }
    const picked  = shownIn(widget)
    await map.trigger('pointermove', { clientX: spot.x, clientY: spot.y })
    const lit = await settled()
    await map.trigger('pointermove', { clientX: -width, clientY: -height })
    const off = await settled()
    await map.trigger('pointermove', { clientX: spot.x, clientY: spot.y })
    await settled()
    await map.trigger('pointerleave')
    const left = await settled()
    await map.trigger('click', { clientX: spot.x, clientY: spot.y })
    const station = STATION.value
    await map.trigger('click', { clientX: -width, clientY: -height })
    expect([lit, off, left, station, STATION.value]).toStrictEqual([
      [PAST.name, true], picked, picked, PAST.station, PAST.station
    ])
  })
})
