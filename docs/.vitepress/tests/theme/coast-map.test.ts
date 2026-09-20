import { type VNode, isVNode }                            from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { STANDING, STATIONS, type Station } from '../../lib/shared/coast.ts'
import { CoastMap }               from '../../theme/components/coast-map.ts'

/** What a render returns, since a component with no instance is driven through its setup. */
type Rendered = VNode & { children: unknown[], props: Record<string, unknown> }

/** How long a card holds open once a pointer leaves the pin, which the clock below runs past. */
const SHUT = 200

// The card is seated once the browser has drawn it, which a plain runtime never does,
// and it closes on a timer, which the clock below runs forward for.
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', vi.fn())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Drives the component the way Vue would, and hands back a fresh render on demand. */
function mounted(): { draw: () => Rendered, fire: (name: string, given?: unknown) => void } {
  const setup = CoastMap.setup as unknown as () => () => Rendered
  const render = setup()
  const fire = (name: string, given: unknown = {}): void => {
    (render().props[name] as (event: unknown) => void)(given)
  }
  return { draw: render, fire }
}

/** A pointer over one gauge's pin, as the rule that finds a gauge reads it. */
const over = (station: string): unknown =>
  ({ target: { closest: () => ({ dataset: { station } }) } })

/** Everything the render put on the page, flattened, so a card is found wherever it sits. */
function through(node: unknown, found: Rendered[] = []): Rendered[] {
  if (Array.isArray(node)) for (const child of node) through(child, found)
  else if (isVNode(node)) {
    found.push(node as Rendered)
    through((node as Rendered).children, found)
  }
  return found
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

/** One row of the key, found by the mark it names. */
const keyed = (drawn: Rendered, mark: string): Rendered =>
  through(drawn).find(node => (node.props?.class as string | undefined) === `tm-chart-key-row tr-${mark}`)!

const glyph = (mark: string): string =>
  through(keyed(mounted().draw(), mark))
    .map(node => (node.props?.innerHTML as string | undefined) ?? '').join('')

describe('the key the chart carries', () => {
  it('names both marks a reader has to tell apart', () => {
    const drawn = mounted().draw()
    expect(said(keyed(drawn, 'anchor'))).toContain('Anchor')
    expect(said(keyed(drawn, 'target'))).toContain('Target')
  })

  it('reads each mark the sentence a station card already states, so the two never differ', () => {
    const drawn = mounted().draw()
    expect(said(keyed(drawn, 'anchor'))).toContain(STANDING.anchor)
    expect(said(keyed(drawn, 'target'))).toContain(STANDING.target)
  })

  it('draws each glyph from the very mark the map draws on the coast', () => {
    expect(glyph('anchor')).toContain('<path d="M5 9 h8 M9 5 v8"')
    expect(glyph('target')).toContain('<circle cx="9" cy="9" r="4"')
  })

  it('gives every row of the key a stop of its own, so a keyboard reaches both', () => {
    const drawn = mounted().draw()
    expect(keyed(drawn, 'anchor').props.tabindex).toBe(0)
    expect(keyed(drawn, 'target').props.tabindex).toBe(0)
  })
})

describe('the map of the gauges', () => {
  it('draws the chart and says how many gauges stand on it before a reader points at one', () => {
    const rest = through(mounted().draw()).find(node => node.props?.class === 'tm-coast-rest')!
    expect(rest.children).toContain(String(STATIONS.length))
    expect(opened(mounted().draw())).toBeUndefined()
  })

  it('opens a card on the gauge a pointer falls inside', () => {
    const map = mounted()
    const one = gauge('Apprenticeshop')
    map.fire('onPointermove', over(one.station))
    expect(said(opened(map.draw())!)).toContain(one.name)
  })

  it('states the gauge’s position as the catalog records it', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    expect(said(opened(map.draw())!)).toContain('44.1075° N, 69.1079° W')
  })

  it('states only the facts the catalog publishes, leaving an empty one off the card', () => {
    const map = mounted()
    const one = STATIONS.find(station => !station.vendor)!
    map.fire('onPointermove', over(one.station))
    const facts = through(opened(map.draw())!).find(node => node.props?.class === 'tm-station-facts')!
    expect(said(facts)).not.toContain('Maker')
  })

  it('names every gauge standing where the one pointed at stands', () => {
    const map = mounted()
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    const card = opened(map.draw())!
    expect(said(card)).toContain('gauges at this place')
    expect(through(card).filter(node => node.props?.class === 'tm-station-name')).toHaveLength(2)
  })

})

describe('what a card says about one gauge', () => {
  it('says of a gauge whose reference is known that the comparison holds it as an anchor', () => {
    const map = mounted()
    map.fire('onPointermove', over(STATIONS.find(station => station.anchor)!.station))
    const card = opened(map.draw())!
    expect(card.props.class).toContain('tm-station-anchor')
    expect(said(card)).toContain('holds it as an anchor')
  })

  it('says it once for two gauges at a place whose vertical references stand the same way', () => {
    const map = mounted()
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    const card = opened(map.draw())!
    expect(through(card).filter(node => node.props?.class === 'tm-station-says')).toHaveLength(1)
  })

  it('says of a gauge with no survey that its elevation is the number the project is after', () => {
    const map = mounted()
    map.fire('onPointermove', over(STATIONS.find(station => !station.anchor)!.station))
    const card = opened(map.draw())!
    expect(card.props.class).toContain('tm-station-target')
    expect(said(card)).toContain('this project is after')
  })

})

describe('where a card sits', () => {
  it('seats the card in the window rather than in the drawing, so it stays on the screen', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    expect(Object.keys(seated(map)).toSorted()).toStrictEqual(['left', 'top'])
    expect(seated(map).left).toMatch(/px$/u)
  })

  it('measures the card once the browser has drawn it, rather than guessing at its size', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(1)
  })

  it('leaves the seat where it was until there is a drawn card to measure', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    const framed = globalThis.requestAnimationFrame as unknown as { mock: { calls: [() => void][] } }
    framed.mock.calls[0]![0]()
    expect(seated(map)).toStrictEqual({ left: '0px', top: '0px' })
  })

  it('widens a card that names two gauges, so standing them side by side fits', () => {
    const map = mounted()
    map.fire('onPointermove', over('Hohonu_tide_Machias_radar'))
    expect(opened(map.draw())!.props.class).toContain('tm-station-pair')
  })

  it('keeps a card that names one gauge to the narrower of the two widths', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    expect(opened(map.draw())!.props.class).toContain('tm-station-lone')
  })
})

describe('following the pointer over the map', () => {
  it('leaves the card alone where a pointer falls on the plate but on no pin', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    map.fire('onPointermove', { target: { closest: () => null } })
    expect(opened(map.draw())).toBeDefined()
  })

  it('closes the card once a pointer has been away long enough to have meant it', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    map.fire('onPointerleave')
    vi.advanceTimersByTime(SHUT + 1)
    expect(opened(map.draw())).toBeUndefined()
  })

  it('keeps the card open for a pointer that comes back before it closes', () => {
    const map = mounted()
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    map.fire('onPointerleave')
    vi.advanceTimersByTime(SHUT - 20)
    map.fire('onPointermove', over(gauge('Apprenticeshop').station))
    vi.advanceTimersByTime(SHUT + 1)
    expect(opened(map.draw())).toBeDefined()
  })

  it('opens the same card for a reader who reaches a pin by keyboard', () => {
    const map = mounted()
    map.fire('onFocusin', over(gauge('Apprenticeshop').station))
    expect(said(opened(map.draw())!)).toContain('Apprenticeshop')
    map.fire('onFocusout')
    vi.advanceTimersByTime(SHUT + 1)
    expect(opened(map.draw())).toBeUndefined()
  })
})
