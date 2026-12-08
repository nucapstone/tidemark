import * as svg                 from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Ground }                      from '../../../../../docs/.vitepress/lib/shared/front/aloft/ground.ts'
import { Cycle }                       from '../../../../../docs/.vitepress/lib/shared/front/cycle/cycle.ts'
import { Layout }                      from '../../../../../docs/.vitepress/lib/shared/front/cycle/layout.ts'
import { SETTLING }                    from '../../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'
import { type Clear, Crossing, stars } from '../../../../../docs/.vitepress/lib/shared/front/cycle/sky.ts'
import { LIGHT, NETWORK }              from '../../../common/front/cycle.ts'

/**
 * The plate as a desktop draws it, a pixel to each of its units and taller than
 * the card, and as a phone draws it, at half that over a card as tall.
 */
const WIDE    = new Layout(NETWORK.plate, { scale: 1, size: [640, 500] })
const PHONE   = new Layout(NETWORK.plate, { scale: 0.5, size: [320, 250] })
const CARD: svg.Point = [430, 395]
const FLIGHTS = NETWORK.flights.map(flight => [flight.number, flight] as const)

const crossed = (flight: (typeof NETWORK.flights)[number], layout = WIDE, card = CARD): Crossing =>
  new Crossing(flight, { layout, network: NETWORK, spec: SETTLING }, card)

/**
 * The cycle `days` from when `flight` flies, on a lap past the first.
 */
const from = (flight: { day: number }, days: number): Cycle =>
  new Cycle(NETWORK, (flight.day + days + NETWORK.length) % NETWORK.length, 2)

/**
 * The map's front along `flight`'s track `days` from when it flies, if its light stands.
 */
const lit = (flight: (typeof NETWORK.flights)[number], days: number) =>
  LIGHT.laid(flight, { cycle: from(flight, days), layout: WIDE, network: NETWORK, spec: SETTLING })

/**
 * The top of the card for a pass flying south and its foot for one flying north.
 */
const entered = (flight: { north: boolean }): number => flight.north ? CARD[1] : 0

interface Placed { r: number, x: number, y: number }

const placed = (clear: readonly Clear[], size: svg.Point = CARD): Placed[] => stars(size, clear).map(star => ({
  r: Number(star.r), x: Number(star.cx), y: Number(star.cy)
}))

const inside = ({ r, x, y }: Placed): boolean => x - r > 0 && y - r > 0 && x + r < CARD[0] && y + r < CARD[1]

/**
 * Tells whether a star comes within its clearance of `word`.
 */
const nearing = (word: Clear) => ({ r, x, y }: Placed): boolean => {
  const reach = r + SETTLING.sky.stars.clear
  return x + reach > word.left && x - reach < word.right && y + reach > word.top && y - reach < word.bottom
}

describe('a flare’s crossing against its swath', () => {
  it.each(FLIGHTS)('starts on pass %i as the map’s swath sets off and not before', (_, flight) => {
    const flare     = crossed(flight)
    const { opens } = flare
    expect([lit(flight, opens - 0.01), flare.moment(from(flight, opens - 0.01))]).toStrictEqual([undefined, 0])
    expect(lit(flight, opens + 0.01)).toBeDefined()
    expect(flare.moment(from(flight, opens + 0.01))).toBeCloseTo(10, 6)
  })

  it.each(FLIGHTS)('ends on pass %i as the map’s swath finishes', (_, flight) => {
    const flare            = crossed(flight)
    const [, last]         = Ground.of(flight, NETWORK.plate).shown(WIDE.shown)
    const [before, after]  = [flare.closes - 0.01, flare.closes + 0.01]
    expect(lit(flight, before)!.front).toBeLessThan(last)
    expect(lit(flight, after)!.front).toBeGreaterThan(last)
    expect(flare.moment(from(flight, before))).toBeCloseTo(flare.duration - 10, 6)
    expect(flare.moment(from(flight, after))).toBe(0)
  })

  it.each(FLIGHTS)('flies pass %i at the front’s own speed on a desktop', (_, flight) => {
    const flare  = crossed(flight)
    const middle = (flare.opens + flare.closes) / 2
    const front  = (lit(flight, middle + 0.1)!.front - lit(flight, middle - 0.1)!.front) / 0.2
    expect(flare.reach / (flare.closes - flare.opens)).toBeCloseTo(front / WIDE.unit, 6)
    expect(flare.exit).toBeLessThan(1)
  })

  it.each(FLIGHTS)('keeps pass %i to the swath’s days and spans the card on a phone', (_, flight) => {
    const card: svg.Point = [350, 400]
    const flare = crossed(flight, PHONE, card)
    const spell = LIGHT.spell(flight, { layout: PHONE, network: NETWORK, spec: SETTLING })
    expect([flare.opens, flare.closes, flare.exit, flare.spare]).toStrictEqual([spell.opens, spell.closes, 1, 0])
    expect(Math.abs(flare.to[1] - flare.from[1])).toBeCloseTo(card[1], 6)
  })

})

describe('a flare’s heading', () => {
  it.each(FLIGHTS)('heads pass %i the way its track runs across the plate', (_, flight) => {
    const ground         = Ground.of(flight, NETWORK.plate)
    const [enter, leave] = ground.crossing
    const [one, other]   = [ground.nadir(enter), ground.nadir(leave)]
    const flare          = crossed(flight)
    expect(flare.deg).toBeCloseTo(Math.atan2(other[1] - one[1], other[0] - one[0]) / svg.DEGREE, 6)
    expect(flare.to[1] < flare.from[1]).toBe(flight.north)
    expect(flare.from[1]).toBeCloseTo(entered(flight), 6)
  })

  it('overlaps two passes whose swaths overlap', () => {
    const [one, other] = [NETWORK.flights[2]!, NETWORK.flights[3]!]
    const cycle        = from(other, 0)
    expect([crossed(one).moment(cycle) > 0, crossed(other).moment(cycle) > 0]).toStrictEqual([true, true])
  })

  it('stands at nothing with no cycle and on the opening lap', () => {
    const flare = crossed(NETWORK.flights[0]!)
    expect([flare.moment(), flare.moment(Cycle.closing(NETWORK))]).toStrictEqual([0, 0])
  })
})

describe('a flare’s line across the card', () => {
  it.each(FLIGHTS)('sets pass %i’s lane from how far across the plate its track runs', (_, flight) => {
    const ground         = Ground.of(flight, NETWORK.plate)
    const [enter, leave] = ground.crossing.map(along => ground.nadir(along)) as [svg.Point, svg.Point]
    const { lane }       = SETTLING.sky
    const flare          = crossed(flight)
    const middle         = flare.from[0] + (flare.to[0] - flare.from[0]) * flare.exit / 2
    const across         = svg.clamp((enter[0] + leave[0]) / 2 / NETWORK.plate.width)
    expect(middle).toBeCloseTo(CARD[0] * (lane.from + lane.span * across), 6)
  })

  it.each(FLIGHTS)('runs pass %i’s thread at least as far as its head flies past the card', (_, flight) => {
    const flare   = crossed(flight)
    const seconds = flare.reach / (flare.closes - flare.opens) * SETTLING.clock.speed * SETTLING.sky.thread.seconds
    expect(flare.thread).toBeCloseTo(Math.max(flare.spare, seconds), 6)
    expect(flare.frames.thread.at(-1)!.transform).toBe(`scaleX(${flare.spare / flare.thread})`)
    expect(crossed(flight, PHONE, [350, 400]).frames.thread.at(-1)!.transform).toBe('scaleX(0)')
  })

  it.each(FLIGHTS)('starts pass %i’s fade as its head leaves the card, or at the burn’s fall where it stays on', (_, flight) => {
    const [desktop, phone] = [crossed(flight), crossed(flight, PHONE, [350, 400])]
    const { fall }         = SETTLING.sky.burn
    expect([desktop, phone].map(flare => flare.frames.rig[2]!.offset))
      .toStrictEqual([Math.min(desktop.exit, fall), Math.min(phone.exit, fall)])
  })
})

describe('a flare’s frames', () => {
  const { frames } = crossed(NETWORK.flights[0]!)

  it.each(['core', 'rig', 'spike', 'thread'] as const)('runs the %s’s offsets in order from 0 to 1', part => {
    const offsets = frames[part].map(frame => frame.offset)
    expect([offsets[0], offsets.at(-1)]).toStrictEqual([0, 1])
    expect(offsets).toStrictEqual(offsets.toSorted((one, other) => one - other))
  })

  it('burns in from nothing and out to nothing, its point glinting once', () => {
    const { glint } = SETTLING.sky
    const seen      = frames.spike.map(frame => frame.opacity)
    expect([frames.rig[0]!.opacity, frames.rig.at(-1)!.opacity]).toStrictEqual([0, 0])
    expect(seen).toStrictEqual([0, 0, 1, 0, 0])
    expect(frames.spike[2]!.offset).toBeCloseTo(crossed(NETWORK.flights[0]!).exit * glint.at, 6)
  })

  it('places the rig on the crossing’s two ends along its heading', () => {
    const flare = crossed(NETWORK.flights[0]!)
    const place = ([x, y]: svg.Point): string =>
      `translate(${svg.fixed(x, 2)}px, ${svg.fixed(y, 2)}px) rotate(${svg.fixed(flare.deg, 3)}deg)`
    expect([frames.rig[0]!.transform, frames.rig.at(-1)!.transform]).toStrictEqual([place(flare.from), place(flare.to)])
  })
})

describe('the stars', () => {
  it('reach both sides of the widest card the page stacks', () => {
    const across = placed([], [1100, 395]).map(star => star.x)
    expect([Math.min(...across) < 40, Math.max(...across) > 1060]).toStrictEqual([true, true])
  })

  it('stand inside the card, the same on every drawing', () => {
    const all = placed([])
    expect(all.length).toBeGreaterThan(0)
    expect(all.filter(value => !inside(value))).toStrictEqual([])
    expect(placed([])).toStrictEqual(all)
  })

  it('keep their clearance from every word, and only the stars near one go', () => {
    const word = { bottom: 200, left: 40, right: 300, top: 150 }
    const kept = placed([word])
    const near = nearing(word)
    expect(kept.filter(near)).toStrictEqual([])
    expect(placed([]).filter(star => !near(star))).toStrictEqual(kept)
    expect(kept.length).toBeLessThan(placed([]).length)
  })
})
