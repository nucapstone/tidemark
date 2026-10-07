// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as gauges     from '../../../../lib/shared/gauges/stations.ts'
import { PAUSES }      from '../../../../lib/shared/timing.ts'
import { CoastMap }    from '../../../../theme/components/gauges/coast-map.ts'
import { after, test } from '../../../common/mounting.ts'

const ANCHOR  = gauges.STATIONS.find(station => station.anchor)!.station
const MACHIAS = 'Hohonu_tide_Machias_radar'
const SHOP    = gauges.STATIONS.find(station => station.name.startsWith('Apprenticeshop'))!
const SHUT    = PAUSES.station
const TARGET  = gauges.STATIONS.find(station => !station.anchor)!.station

const at   = (station: string): string => `[data-station="${station}"]`
const card = (): HTMLElement | null => document.querySelector('.tm-station')

const keyed = (name: string): HTMLElement => [...document.querySelectorAll<HTMLElement>('.tm-mark-key-row')]
  .find(row => row.textContent!.includes(name))!

/**
 * The glyph the map's key draws in the row naming `mark`.
 */
const glyph = (mark: string): string => keyed(mark).querySelector('.tm-mark-key-mark')!.innerHTML

/**
 * The map on an empty page, beside a way to point at a gauge, to press a key on
 * one, to cross the plate between them, and to leave the map altogether.
 */
const map = () => {
  const drawn = mount(CoastMap, { attachTo: document.body })
  return {
    graze : () => drawn.find('.tm-coast-plate').trigger('pointermove'),
    leave : () => drawn.trigger('pointerleave'),
    point : (station: string, sent = 'pointermove') => drawn.find(`${at(station)} > *`).trigger(sent),
    press : (station: string, key: string) => drawn.find(at(station)).trigger('keydown', { key })
  }
}

const pin = (station: string): SVGElement => document.querySelector(`.tm-coast-plate ${at(station)}`)!

describe('the key the chart carries', () => {
  test('names every mark a reader has to tell apart', () => {
    map()
    for (const mark of gauges.KEY) expect(keyed(mark.name).textContent).toContain(mark.name)
  })

  test('names each mark in its words alone, leaving the sentence on its kind to the station card', () => {
    map()
    for (const mark of gauges.KEY) expect(keyed(mark.name).textContent).toBe(mark.name)
  })

  test('draws each glyph from the very mark the map draws on the coast', () => {
    map()
    expect(glyph('Anchor')).toContain('<path d="M5 9 h8 M9 5 v8"')
    expect(glyph('Target')).toContain('<circle cx="9" cy="9" r="4"')
    expect(glyph('Retired')).toContain('tm-pin-retired')
  })

  test('gives every row of the key a stop of its own, so a keyboard reaches each', () => {
    map()
    for (const mark of gauges.KEY) expect(keyed(mark.name).tabIndex).toBe(0)
  })
})

describe('the map of the gauges', () => {
  test('draws the chart and says how many gauges stand on it before a reader points at one', () => {
    map()
    expect(document.querySelector('.tm-coast-rest')!.textContent).toContain(String(gauges.STATIONS.length))
    expect(card()).toBeNull()
  })

  test('keeps the caption’s room while a card is up, so the page beneath holds still', async () => {
    await map().point(SHOP.station)
    const rest = document.querySelector<HTMLElement>('.tm-coast-rest')!
    expect(rest.textContent).toContain(String(gauges.STATIONS.length))
    expect(rest.style.visibility).toBe('hidden')
  })

  test('opens a card on the gauge a pointer falls inside', async () => {
    await map().point(SHOP.station)
    expect(card()!.textContent).toContain(SHOP.name)
  })

  test('states the gauge’s position as the catalog records it', async () => {
    await map().point(SHOP.station)
    expect(card()!.textContent).toContain('44.1075° N, 69.1079° W')
  })

  test('states only the facts the catalog publishes, leaving an empty one off the card', async () => {
    await map().point(gauges.STATIONS.find(station => !station.vendor)!.station)
    expect(card()!.querySelector('.tm-station-facts')!.textContent).not.toContain('Vendor')
  })
})

describe('what a card says about one gauge', () => {
  test('says of a gauge whose reference is known that the comparison holds it as an anchor', async () => {
    await map().point(ANCHOR)
    expect(card()!.classList).toContain('tm-station-anchor')
    expect(card()!.textContent).toContain('holds it as an anchor')
  })

  test('says it once for two gauges at a place whose vertical references stand the same way', async () => {
    await map().point(MACHIAS)
    expect(card()!.querySelectorAll('.tm-station-says')).toHaveLength(1)
  })

  test('says of a gauge with no survey that its elevation is the number the project is after', async () => {
    await map().point(TARGET)
    expect(card()!.classList).toContain('tm-station-target')
    expect(card()!.textContent).toContain('this project is after')
  })
})

describe('where a card sits', () => {
  test('seats the card in the window rather than in the drawing, so it stays on the screen', async () => {
    await map().point(SHOP.station)
    expect(card()!.style.left.endsWith('px')).toBe(true)
    expect(card()!.style.top.endsWith('px')).toBe(true)
  })

  test('measures the gauge once, when the card opens beside it', async () => {
    const drawn    = map()
    const measured = vi.spyOn(pin(SHOP.station), 'getBoundingClientRect')
    await drawn.point(SHOP.station)
    expect(measured).toHaveBeenCalledOnce()
  })

  test('does no further work while the pointer rests on the pin it already opened', async () => {
    const drawn    = map()
    const measured = vi.spyOn(pin(SHOP.station), 'getBoundingClientRect')
    await drawn.point(SHOP.station)
    await drawn.point(SHOP.station)
    await drawn.point(SHOP.station)
    expect(measured).toHaveBeenCalledOnce()
  })

  test('reads a card by the kind of gauge the place holds rather than by how many', async () => {
    const drawn = map()
    await drawn.point(MACHIAS)
    expect(card()!.classList).toContain('tm-station-target')
    await drawn.point(ANCHOR)
    expect(card()!.classList).toContain('tm-station-anchor')
  })
})

describe('following the pointer over the map', () => {
  test('leaves the card alone where a pointer falls on the plate but on no pin', async () => {
    const drawn = map()
    await drawn.point(SHOP.station)
    await drawn.graze()
    expect(card()).not.toBeNull()
  })

  test('closes the card once a pointer has been away long enough to have meant it', async () => {
    const drawn = map()
    await drawn.point(SHOP.station)
    await drawn.leave()
    await after(SHUT)
    expect(card()).toBeNull()
  })

  test('keeps the card open for a pointer that comes back before it closes', async () => {
    const drawn = map()
    await drawn.point(SHOP.station)
    await drawn.leave()
    await after(SHUT / 2)
    await drawn.point(SHOP.station)
    await after(SHUT)
    expect(card()).not.toBeNull()
  })
})

describe('reaching a gauge by keyboard', () => {
  test('opens the same card for a reader who tabs onto a pin, and closes it once they tab away', async () => {
    const drawn = map()
    await drawn.point(SHOP.station, 'focusin')
    expect(card()!.textContent).toContain(SHOP.name)
    await drawn.point(SHOP.station, 'focusout')
    await after(SHUT)
    expect(card()).toBeNull()
  })

  test('points a screen reader at the card the gauge opened', async () => {
    await map().point(SHOP.station, 'focusin')
    expect(pin(SHOP.station).getAttribute('aria-describedby')).toBe(card()!.id)
  })

  test('closes the card on the escape key', async () => {
    const drawn = map()
    await drawn.point(SHOP.station, 'focusin')
    await drawn.press(SHOP.station, 'Escape')
    await after(SHUT)
    expect(card()).toBeNull()
  })

  test.each(['Enter', ' '])('opens the card again on %j for a reader still on the gauge', async key => {
    const drawn = map()
    await drawn.point(SHOP.station, 'focusin')
    await drawn.press(SHOP.station, 'Escape')
    await after(SHUT)
    await drawn.press(SHOP.station, key)
    expect(card()!.textContent).toContain(SHOP.name)
  })

  test('leaves every other key alone', async () => {
    const drawn = map()
    await drawn.point(SHOP.station, 'focusin')
    await drawn.press(SHOP.station, 'a')
    await after(SHUT)
    expect(card()).not.toBeNull()
  })
})

describe('marking the gauge whose card is open', () => {
  test('marks the gauge whose card is open, so the map shows which one the card names', async () => {
    await map().point(SHOP.station)
    expect('open' in pin(SHOP.station).dataset).toBe(true)
  })

  test('carries the mark to the gauge a pointer moves on to, leaving one marked at a time', async () => {
    const drawn = map()
    await drawn.point(SHOP.station)
    await drawn.point(ANCHOR)
    expect('open' in pin(SHOP.station).dataset).toBe(false)
    expect(pin(SHOP.station).getAttribute('aria-describedby')).toBeNull()
    expect('open' in pin(ANCHOR).dataset).toBe(true)
  })

  test('clears the mark once the card closes, so no gauge is left standing open', async () => {
    const drawn = map()
    await drawn.point(SHOP.station)
    await drawn.leave()
    await after(SHUT)
    expect('open' in pin(SHOP.station).dataset).toBe(false)
  })
})

describe('a place where more than one gauge stands', () => {
  test('names a place once however many gauges stand there', async () => {
    await map().point(MACHIAS)
    expect(card()!.querySelectorAll('.tm-station-name')).toHaveLength(1)
    expect(card()!.textContent).not.toContain('Hohonu_tide_Machias')
  })

  test('names every sensor the gauges at one place read', async () => {
    await map().point(MACHIAS)
    expect(card()!.textContent).toContain('Radar, Ultrasonic')
  })

  test('writes a value the catalog spells in lower case the way the catalog spells it', async () => {
    await map().point(gauges.STATIONS.find(station => station.vendor === 'usgs')!.station)
    expect(card()!.textContent).toContain('USGS')
    expect(card()!.textContent).not.toContain('usgs')
  })

  test('states a fact once where every gauge at a place carries the same one', async () => {
    await map().point(MACHIAS)
    const facts = card()!.querySelectorAll('.tm-station-facts')
    expect(facts).toHaveLength(1)
    expect(facts[0]!.textContent!.split('NAVD88')).toHaveLength(2)
  })
})
