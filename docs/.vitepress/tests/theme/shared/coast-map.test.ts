// @vitest-environment happy-dom
import { PAUSES }               from '@tidemark/kit/drawing'
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import * as gauges     from '../../../lib/shared/gauges/map/stations.ts'
import { CoastMap }    from '../../../theme/shared/coast-map.tsx'
import { after, test } from '../../common/harness/mounting.ts'

const ANCHOR  = gauges.STATIONS.find(station => station.anchor)!.station
const MACHIAS = 'Hohonu_tide_Machias_radar'
const SHOP    = gauges.STATIONS.find(station => station.name.startsWith('Apprenticeshop'))!
const SHUT    = PAUSES.station
const TARGET  = gauges.STATIONS.find(station => !station.anchor)!.station

const at   = (station: string): string => `[data-station="${station}"]`
const card = (): HTMLElement | null => document.querySelector('[data-standing]')

const keyed = (name: string): HTMLElement => [...document.querySelectorAll<HTMLElement>('.tm-mark-key-row')]
  .find(row => row.textContent!.includes(name))!

/**
 * The glyph the map's key draws in the row naming `mark`.
 */
const glyph = (mark: string): string => keyed(mark).querySelector('.tm-mark-key-mark')!.innerHTML

/**
 * The map on an empty page picking `picked` among the gauges `offered`, beside
 * a way to point at a gauge, to press a key on one, to cross the plate between
 * them, and to leave the map altogether.
 */
const map = (picked: string | null = null, offered: readonly string[] | null = null) => {
  const drawn = mount(CoastMap, { attachTo: document.body, props: { offered, picked } })
  return {
    drawn,
    graze : () => drawn.find('[data-plate]').trigger('pointermove'),
    leave : () => drawn.trigger('pointerleave'),
    point : (station: string, sent = 'pointermove') => drawn.find(`${at(station)} > *`).trigger(sent),
    press : (station: string, key: string) => drawn.find(at(station)).trigger('keydown', { key })
  }
}

const pin = (station: string): SVGElement => document.querySelector(`[data-plate] ${at(station)}`)!

describe('the key the chart carries', () => {
  test.for(gauges.KEY)('names $name in its words alone, leaving the sentence on its kind to the station card, '
                     + 'on a row of its own a keyboard stops at', ({ name }) => {
    map()
    expect([keyed(name).textContent, keyed(name).tabIndex]).toStrictEqual([name, 0])
  })

  test('draws each glyph from the very mark the map draws on the coast', () => {
    map()
    expect(glyph('Anchor')).toContain('<path d="M5 9 h8 M9 5 v8"')
    expect(glyph('Target')).toContain('<circle cx="9" cy="9" r="4"')
    expect(glyph('Retired')).toContain('data-retired=""')
  })
})

describe('the map of the gauges', () => {
  test('draws the chart and says how many gauges stand on it before a reader points at one', () => {
    map()
    expect(document.querySelector('[data-rest]')!.textContent).toContain(String(gauges.STATIONS.length))
    expect(card()).toBeNull()
  })

  test('keeps the caption’s room while a card is up, so the page beneath holds still', async () => {
    await map().point(SHOP.station)
    const rest = document.querySelector<HTMLElement>('[data-rest]')!
    expect(rest.textContent).toContain(String(gauges.STATIONS.length))
    expect(rest.style.visibility).toBe('hidden')
  })

  test('opens a card on the gauge a pointer falls inside', async () => {
    await map().point(SHOP.station)
    expect(card()!.textContent).toContain(SHOP.name)
  })

  test('states the gauge’s position as the catalog records it, on the card’s own surface rather than its band', async () => {
    await map().point(SHOP.station)
    const coords = card()!.querySelector('[data-coords]')!
    expect([coords.textContent, coords.classList.contains('bg-elevated')]).toStrictEqual(['44.1075° N, 69.1079° W', true])
  })

  test.each([
    { label: 'Vendor', station: gauges.STATIONS.find(station => !station.vendor)!.station },
    { label: 'Sensor', station: 'Hohonu_tide_Port_Clyde_ME'                               }
  ])('states only the facts the catalog publishes, leaving $label off the card of $station', async ({ label, station }) => {
    await map().point(station)
    expect(card()!.querySelector('[data-facts]')!.textContent).not.toContain(label)
  })
})

describe('what a card says about one gauge', () => {
  test('says of a gauge whose reference is known that the comparison holds it as an anchor', async () => {
    await map().point(ANCHOR)
    expect(card()!.dataset.standing).toBe('anchor')
    expect(card()!.textContent).toContain('holds it as an anchor')
  })

  test('says it once for two gauges at a place whose vertical references stand the same way', async () => {
    await map().point(MACHIAS)
    expect(card()!.querySelectorAll('[data-says]')).toHaveLength(1)
  })

  test('says of a gauge with no survey that its elevation is the number the project is after', async () => {
    await map().point(TARGET)
    expect(card()!.dataset.standing).toBe('target')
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
    expect(card()!.dataset.standing).toBe('target')
    await drawn.point(ANCHOR)
    expect(card()!.dataset.standing).toBe('anchor')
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
    expect(card()!.querySelectorAll('[data-name]')).toHaveLength(1)
    expect(card()!.textContent).not.toContain('Hohonu_tide_Machias')
  })

  test('names every sensor the gauges at one place read', async () => {
    await map().point(MACHIAS)
    expect(card()!.textContent).toContain('Radar, Ultrasonic')
  })

  test('writes a value the catalog holds in lower case with a capital', async () => {
    await map().point(MACHIAS)
    expect(card()!.textContent).toContain('Ultrasonic')
    expect(card()!.textContent).not.toContain('ultrasonic')
  })

  test('states a fact once where every gauge at a place carries the same one', async () => {
    await map().point(MACHIAS)
    const facts = card()!.querySelectorAll('[data-facts]')
    expect(facts).toHaveLength(1)
    expect(facts[0]!.textContent!.split('NAVD88')).toHaveLength(2)
  })
})

describe('a map a page picks a gauge on', () => {
  test('rings the pin of the picked gauge’s place alone', () => {
    map(TARGET)
    expect(document.querySelectorAll('[data-picked]')).toHaveLength(1)
    expect(pin(TARGET).dataset).toHaveProperty('picked')
  })

  test.each([['a press', 'click', {}], ['Enter', 'keydown', { key: 'Enter' }], ['the space bar', 'keydown', { key: ' ' }]] as const)(
    'picks the gauge of the place %s reaches',
    async (_, sent, detail) => {
      const { drawn } = map(TARGET)
      await drawn.find(at(ANCHOR)).trigger(sent, detail)
      expect(drawn.emitted('update:picked')).toStrictEqual([[ANCHOR]])
    }
  )

  test('picks the gauge it offers at a place holding two', async () => {
    const site  = gauges.SITE_OF.get(MACHIAS)!
    const { drawn } = map(TARGET, [site.at(-1)!.station])
    await drawn.find(at(site[0]!.station)).trigger('click')
    expect(drawn.emitted('update:picked')).toStrictEqual([[site.at(-1)!.station]])
  })

  test('sets back a place it offers no gauge at, and picks nothing there', async () => {
    const { drawn } = map(TARGET, [TARGET])
    await drawn.find(at(ANCHOR)).trigger('click')
    expect(pin(ANCHOR).dataset).toHaveProperty('unoffered')
    expect(pin(TARGET).dataset).not.toHaveProperty('unoffered')
    expect(drawn.emitted('update:picked')).toBeUndefined()
  })

  test('picks nothing where the page hands it no gauge', async () => {
    const { drawn } = map()
    await drawn.find(at(ANCHOR)).trigger('click')
    expect(drawn.emitted('update:picked')).toBeUndefined()
    expect(document.querySelector('[data-picking]')).toBeNull()
  })
})
