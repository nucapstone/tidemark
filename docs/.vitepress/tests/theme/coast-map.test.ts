// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { KEY, STANDING, STATIONS, type Station } from '../../lib/shared/stations.ts'
import { CoastMap }                              from '../../theme/components/coast-map.ts'
import { after, mounted, test }                  from '../common/mounting.ts'

const SHUT = 200

const pin    = (station: string): SVGElement => document.querySelector(`.tm-coast-plate [data-station="${station}"]`)!
const inside = (station: string): Element => pin(station).firstElementChild!
const card   = (): HTMLElement | null => document.querySelector('.tm-station')
const gauge  = (name: string): Station => STATIONS.find(one => one.name.startsWith(name))!
const keyed  = (name: string): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>('.tm-chart-key-row')].find(row => row.textContent!.includes(name))!

const map = () => {
  const drawn = mounted(CoastMap)
  return {
    ...drawn,
    leave : () => drawn.fire(document.querySelector('.tm-coast')!, 'pointerleave'),
    point : (station: string, sent = 'pointermove') => drawn.fire(inside(station), sent)
  }
}

describe('the key the chart carries', () => {
  test('names every mark a reader has to tell apart', () => {
    map()
    for (const mark of KEY) expect(keyed(mark.name).textContent).toContain(mark.name)
  })

  test('reads each mark the sentence a station card already states, so the two never differ', () => {
    map()
    expect(keyed('Anchor').textContent).toContain(STANDING.anchor)
    expect(keyed('Target').textContent).toContain(STANDING.target)
  })

  test('draws each glyph from the very mark the map draws on the coast', () => {
    map()
    const glyph = (mark: string): string => keyed(mark).querySelector('.tm-chart-key-mark')!.innerHTML
    expect(glyph('Anchor')).toContain('<path d="M5 9 h8 M9 5 v8"')
    expect(glyph('Target')).toContain('<circle cx="9" cy="9" r="4"')
    expect(glyph('Retired')).toContain('tm-pin-retired')
  })

  test('gives every row of the key a stop of its own, so a keyboard reaches each', () => {
    map()
    for (const mark of KEY) expect(keyed(mark.name).tabIndex).toBe(0)
  })
})

describe('the map of the gauges', () => {
  test('draws the chart and says how many gauges stand on it before a reader points at one', () => {
    map()
    expect(document.querySelector('.tm-coast-rest')!.textContent).toContain(String(STATIONS.length))
    expect(card()).toBeNull()
  })

  test('opens a card on the gauge a pointer falls inside', async () => {
    const one = gauge('Apprenticeshop')
    await map().point(one.station)
    expect(card()!.textContent).toContain(one.name)
  })

  test('states the gauge’s position as the catalog records it', async () => {
    await map().point(gauge('Apprenticeshop').station)
    expect(card()!.textContent).toContain('44.1075° N, 69.1079° W')
  })

  test('states only the facts the catalog publishes, leaving an empty one off the card', async () => {
    await map().point(STATIONS.find(station => !station.vendor)!.station)
    expect(card()!.querySelector('.tm-station-facts')!.textContent).not.toContain('Maker')
  })
})

describe('what a card says about one gauge', () => {
  test('says of a gauge whose reference is known that the comparison holds it as an anchor', async () => {
    await map().point(STATIONS.find(station => station.anchor)!.station)
    expect(card()!.classList).toContain('tm-station-anchor')
    expect(card()!.textContent).toContain('holds it as an anchor')
  })

  test('says it once for two gauges at a place whose vertical references stand the same way', async () => {
    await map().point('Hohonu_tide_Machias_radar')
    expect(card()!.querySelectorAll('.tm-station-says')).toHaveLength(1)
  })

  test('says of a gauge with no survey that its elevation is the number the project is after', async () => {
    await map().point(STATIONS.find(station => !station.anchor)!.station)
    expect(card()!.classList).toContain('tm-station-target')
    expect(card()!.textContent).toContain('this project is after')
  })
})

describe('where a card sits', () => {
  test('seats the card in the window rather than in the drawing, so it stays on the screen', async () => {
    await map().point(gauge('Apprenticeshop').station)
    expect(card()!.style.left).toMatch(/px$/u)
    expect(card()!.style.top).toMatch(/px$/u)
  })

  test('measures the card once the browser has drawn it, rather than guessing at its size', async () => {
    await map().point(gauge('Apprenticeshop').station)
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(1)
  })

  // A pointer resting on one pin sends a move event per frame, and the card cannot change.
  test('does no further work while the pointer rests on the pin it already opened', async () => {
    const drawn = map()
    const at    = gauge('Apprenticeshop').station
    await drawn.point(at)
    await drawn.point(at)
    await drawn.point(at)
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(1)
  })

  test('leaves the seat where it was when the frame comes before the card is drawn', async () => {
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run() })
    await map().point(gauge('Apprenticeshop').station)
    expect([card()!.style.left, card()!.style.top]).toStrictEqual(['0px', '0px'])
  })

  test('reads a card by the kind of gauge the place holds rather than by how many', async () => {
    const drawn = map()
    await drawn.point('Hohonu_tide_Machias_radar')
    expect(card()!.classList).toContain('tm-station-target')
    await drawn.point(STATIONS.find(station => station.anchor)!.station)
    expect(card()!.classList).toContain('tm-station-anchor')
  })
})

describe('following the pointer over the map', () => {
  test('leaves the card alone where a pointer falls on the plate but on no pin', async () => {
    const drawn = map()
    await drawn.point(gauge('Apprenticeshop').station)
    await drawn.fire(document.querySelector('.tm-coast-plate')!, 'pointermove')
    expect(card()).not.toBeNull()
  })

  test('closes the card once a pointer has been away long enough to have meant it', async () => {
    const drawn = map()
    await drawn.point(gauge('Apprenticeshop').station)
    await drawn.leave()
    await after(SHUT + 1)
    expect(card()).toBeNull()
  })

  test('keeps the card open for a pointer that comes back before it closes', async () => {
    const drawn = map()
    await drawn.point(gauge('Apprenticeshop').station)
    await drawn.leave()
    await after(SHUT - 20)
    await drawn.point(gauge('Apprenticeshop').station)
    await after(SHUT + 1)
    expect(card()).not.toBeNull()
  })

  test('opens the same card for a reader who reaches a pin by keyboard', async () => {
    const drawn = map()
    await drawn.point(gauge('Apprenticeshop').station, 'focusin')
    expect(card()!.textContent).toContain('Apprenticeshop')
    await drawn.fire(inside(gauge('Apprenticeshop').station), 'focusout')
    await after(SHUT + 1)
    expect(card()).toBeNull()
  })
})

describe('marking the gauge whose card is open', () => {
  test('marks the gauge whose card is open, so the map shows which one the card names', async () => {
    await map().point(gauge('Apprenticeshop').station)
    expect('open' in pin(gauge('Apprenticeshop').station).dataset).toBe(true)
  })

  test('carries the mark to the gauge a pointer moves on to, leaving one marked at a time', async () => {
    const [first, next] = [gauge('Apprenticeshop').station, STATIONS.find(station => station.anchor)!.station]
    const drawn         = map()
    await drawn.point(first)
    await drawn.point(next)
    expect('open' in pin(first).dataset).toBe(false)
    expect('open' in pin(next).dataset).toBe(true)
  })

  test('clears the mark once the card closes, so no gauge is left standing open', async () => {
    const drawn = map()
    await drawn.point(gauge('Apprenticeshop').station)
    await drawn.leave()
    await after(SHUT + 1)
    expect('open' in pin(gauge('Apprenticeshop').station).dataset).toBe(false)
  })
})

describe('a place where more than one gauge stands', () => {
  test('names a place once however many gauges stand there', async () => {
    await map().point('Hohonu_tide_Machias_radar')
    expect(card()!.querySelectorAll('.tm-station-name')).toHaveLength(1)
    expect(card()!.textContent).not.toContain('Hohonu_tide_Machias')
  })

  test('names every sensor the gauges at one place read', async () => {
    await map().point('Hohonu_tide_Machias_radar')
    expect(card()!.textContent).toContain('Radar, Ultrasonic')
  })

  test('writes a value the catalog spells in lower case the way the catalog spells it', async () => {
    await map().point(STATIONS.find(station => station.vendor === 'usgs')!.station)
    expect(card()!.textContent).toContain('USGS')
    expect(card()!.textContent).not.toContain('usgs')
  })

  test('states a fact once where every gauge at a place carries the same one', async () => {
    await map().point('Hohonu_tide_Machias_radar')
    const facts = card()!.querySelectorAll('.tm-station-facts')
    expect(facts).toHaveLength(1)
    expect(facts[0]!.textContent!.match(/NAVD88/gu)).toHaveLength(1)
  })
})
