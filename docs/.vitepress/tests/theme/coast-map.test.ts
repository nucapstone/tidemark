import { describe, expect, vi } from 'vitest'

import { KEY, STANDING, STATIONS, type Station }            from '../../lib/shared/stations.ts'
import { CoastMap }                                    from '../../theme/components/coast-map.ts'
import { mounted, test, through, type Rendered } from '../common/mounting.ts'

/** How long a card holds open once a pointer leaves the pin, which the clock below runs past. */
const SHUT = 200

interface Pin {
  dataset         : { station: string }
  marks           : Set<string>
  removeAttribute : (name: string) => void
  setAttribute    : (name: string) => void
}

/** One gauge's pin as the map reads it, holding whatever mark the map puts on it. */
const pin = (station: string): Pin => {
  const marks = new Set<string>()
  return {
    dataset         : { station },
    marks,
    removeAttribute : name => { marks.delete(name) },
    setAttribute    : name => { marks.add(name) }
  }
}

/** A pointer over one gauge's pin, as the rule that finds a gauge reads it. */
const over = (station: string): unknown => ({ target: { closest: () => pin(station) } })

/** A pointer resting on one pin, which reads back the very same element every time. */
const resting = (station: string): unknown => {
  const one = pin(station)
  return { target: { closest: () => one } }
}

/** A pointer on one pin, beside that pin, so a case can read the marks it ends up carrying. */
const reaching = (station: string): { at: Pin, event: unknown } => {
  const at = pin(station)
  return { at, event: { target: { closest: () => at } } }
}

/** The card a render opened, or nothing where none is open. */
const opened = (drawn: Rendered): Rendered | undefined =>
  through(drawn).find(node => (node.props?.class as string[] | undefined)?.includes('tm-station'))

/** Every word a card puts on the page, which is what a reader ends up reading. */
const said = (node: Rendered): string =>
  through(node).map(one => typeof one.children === 'string' ? one.children : '').join(' ')

const gauge = (name: string): Station => STATIONS.find(one => one.name.startsWith(name))!

/** Where the card a render opened was seated, which the rule at `lib/shared/seating.ts` decides. */
const seated = (map: ReturnType<typeof mounted>): Record<string, string> =>
  opened(map.draw())!.props.style as Record<string, string>

/** One row of the key, found by the word it names rather than by the mark it paints with. */
const keyed = (drawn: Rendered, name: string): Rendered =>
  through(drawn)
    .filter(node => (node.props?.class as string | undefined)?.startsWith('tm-chart-key-row'))
    .find(row => said(row).includes(name))!

const glyph = (mark: string): string =>
  through(keyed(mounted(CoastMap, {}, {}).draw(), mark))
    .map(node => (node.props?.innerHTML as string | undefined) ?? '').join('')

describe('the key the chart carries', () => {
  test('names every mark a reader has to tell apart', () => {
    const drawn = mounted(CoastMap, {}, {}).draw()
    for (const mark of KEY) expect(said(keyed(drawn, mark.name))).toContain(mark.name)
  })

  test('reads each mark the sentence a station card already states, so the two never differ', () => {
    const drawn = mounted(CoastMap, {}, {}).draw()
    expect(said(keyed(drawn, 'Anchor'))).toContain(STANDING.anchor)
    expect(said(keyed(drawn, 'Target'))).toContain(STANDING.target)
  })

  test('draws each glyph from the very mark the map draws on the coast', () => {
    expect(glyph('Anchor')).toContain('<path d="M5 9 h8 M9 5 v8"')
    expect(glyph('Target')).toContain('<circle cx="9" cy="9" r="4"')
    expect(glyph('Retired')).toContain('tm-pin-retired')
  })

  test('gives every row of the key a stop of its own, so a keyboard reaches each', () => {
    const drawn = mounted(CoastMap, {}, {}).draw()
    for (const mark of KEY) expect(keyed(drawn, mark.name).props.tabindex).toBe(0)
  })
})

describe('the map of the gauges', () => {
  test('draws the chart and says how many gauges stand on it before a reader points at one', () => {
    const rest = through(mounted(CoastMap, {}, {}).draw()).find(node => node.props?.class === 'tm-coast-rest')!
    expect(rest.children).toContain(String(STATIONS.length))
    expect(opened(mounted(CoastMap, {}, {}).draw())).toBeUndefined()
  })

  test('opens a card on the gauge a pointer falls inside', () => {
    const map = mounted(CoastMap, {}, {})
    const one = gauge('Apprenticeshop')
    map.fire('onPointermove', over(one.station))
    expect(said(opened(map.draw())!)).toContain(one.name)
  })

  test('states the gauge’s position as the catalog records it', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    expect(said(opened(map.draw())!)).toContain('44.1075° N, 69.1079° W')
  })

  test('states only the facts the catalog publishes, leaving an empty one off the card', () => {
    const map = mounted(CoastMap, {}, {})
    const one = STATIONS.find(station => !station.vendor)!
    map.fire('onPointermove', over(one.station))
    const facts = through(opened(map.draw())!).find(node => node.props?.class === 'tm-station-facts')!
    expect(said(facts)).not.toContain('Maker')
  })

})

describe('what a card says about one gauge', () => {
  test('says of a gauge whose reference is known that the comparison holds it as an anchor', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(STATIONS.find(station => station.anchor)!.station))
    const card = opened(map.draw())!
    expect(card.props.class).toContain('tm-station-anchor')
    expect(said(card)).toContain('holds it as an anchor')
  })

  test('says it once for two gauges at a place whose vertical references stand the same way', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    const card = opened(map.draw())!
    expect(through(card).filter(node => node.props?.class === 'tm-station-says')).toHaveLength(1)
  })

  test('says of a gauge with no survey that its elevation is the number the project is after', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(STATIONS.find(station => !station.anchor)!.station))
    const card = opened(map.draw())!
    expect(card.props.class).toContain('tm-station-target')
    expect(said(card)).toContain('this project is after')
  })

})

describe('where a card sits', () => {
  test('seats the card in the window rather than in the drawing, so it stays on the screen', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    expect(Object.keys(seated(map)).toSorted()).toStrictEqual(['left', 'top'])
    expect(seated(map).left).toMatch(/px$/u)
  })

  test('measures the card once the browser has drawn it, rather than guessing at its size', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(1)
  })

  // A pointer resting on one pin sends a move event per frame, and the card cannot change.
  test('does no further work while the pointer rests on the pin it already opened', () => {
    const map   = mounted(CoastMap, {}, {})
    const event = resting(gauge('Apprenticeshop').station)
    map.fire('onPointermove', event)
    map.fire('onPointermove', event)
    map.fire('onPointermove', event)
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(1)
  })

  test('leaves the seat where it was until there is a drawn card to measure', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    const framed = globalThis.requestAnimationFrame as unknown as { mock: { calls: [() => void][] } }
    framed.mock.calls[0]![0]()
    expect(seated(map)).toStrictEqual({ left: '0px', top: '0px' })
  })

  test('reads a card by the kind of gauge the place holds rather than by how many', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    expect(opened(map.draw())!.props.class).toContain('tm-station-target')
    map.fire('onPointermove', over(STATIONS.find(station => station.anchor)!.station))
    expect(opened(map.draw())!.props.class).toContain('tm-station-anchor')
  })
})

describe('following the pointer over the map', () => {
  test('leaves the card alone where a pointer falls on the plate but on no pin', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    map.fire('onPointermove', { target: { closest: () => null } })
    expect(opened(map.draw())).toBeDefined()
  })

  test('closes the card once a pointer has been away long enough to have meant it', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    map.fire('onPointerleave')
    vi.advanceTimersByTime(SHUT + 1)
    expect(opened(map.draw())).toBeUndefined()
  })

  test('keeps the card open for a pointer that comes back before it closes', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    map.fire('onPointerleave')
    vi.advanceTimersByTime(SHUT - 20)
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    vi.advanceTimersByTime(SHUT + 1)
    expect(opened(map.draw())).toBeDefined()
  })

  test('opens the same card for a reader who reaches a pin by keyboard', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onFocusin', over(gauge('Apprenticeshop').station))
    expect(said(opened(map.draw())!)).toContain('Apprenticeshop')
    map.fire('onFocusout')
    vi.advanceTimersByTime(SHUT + 1)
    expect(opened(map.draw())).toBeUndefined()
  })
})

describe('marking the gauge whose card is open', () => {
  test('marks the gauge whose card is open, so the map shows which one the card names', () => {
    const map            = mounted(CoastMap, {}, {})
    const { at, event }  = reaching(gauge('Apprenticeshop').station)
    map.fire('onPointermove', event)
    expect(at.marks.has('data-open')).toBe(true)
  })

  test('carries the mark to the gauge a pointer moves on to, leaving one marked at a time', () => {
    const map   = mounted(CoastMap, {}, {})
    const first = reaching(gauge('Apprenticeshop').station)
    const next  = reaching(STATIONS.find(station => station.anchor)!.station)
    map.fire('onPointermove', first.event)
    map.fire('onPointermove', next.event)
    expect(first.at.marks.has('data-open')).toBe(false)
    expect(next.at.marks.has('data-open')).toBe(true)
  })

  test('clears the mark once the card closes, so no gauge is left standing open', () => {
    const map           = mounted(CoastMap, {}, {})
    const { at, event } = reaching(gauge('Apprenticeshop').station)
    map.fire('onPointermove', event)
    map.fire('onPointerleave')
    vi.advanceTimersByTime(SHUT + 1)
    expect(at.marks.has('data-open')).toBe(false)
  })
})

describe('a place where more than one gauge stands', () => {
  test('names a place once however many gauges stand there', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    const card = opened(map.draw())!
    expect(through(card).filter(node => node.props?.class === 'tm-station-name')).toHaveLength(1)
    expect(said(card)).not.toContain('Hohonu_tide_Machias')
  })

  test('names every sensor the gauges at one place read', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    expect(said(opened(map.draw())!)).toContain('Radar, Ultrasonic')
  })

  test('writes a value the catalog spells in lower case the way the catalog spells it', () => {
    const map = mounted(CoastMap, {}, {})
    const usgs = STATIONS.find(station => station.vendor === 'usgs')!
    map.fire('onPointermove', over(usgs.station))
    expect(said(opened(map.draw())!)).toContain('USGS')
    expect(said(opened(map.draw())!)).not.toContain('usgs')
  })

  test('states a fact once where every gauge at a place carries the same one', () => {
    const map = mounted(CoastMap, {}, {})
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    const facts = through(opened(map.draw())!).filter(node => node.props?.class === 'tm-station-facts')
    expect(facts).toHaveLength(1)
    expect(said(facts[0]!).match(/NAVD88/gu)).toHaveLength(1)
  })
})
