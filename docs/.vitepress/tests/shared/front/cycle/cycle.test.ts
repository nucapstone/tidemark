import { smoothstep }           from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Cycle }    from '../../../../lib/shared/front/cycle/cycle.ts'
import { Network }  from '../../../../lib/shared/front/cycle/network.ts'
import { SETTLING } from '../../../../lib/shared/front/cycle/schemas.ts'

const NETWORK               = new Network()
const { clock, fan, rings } = SETTLING
const FIRST                 = NETWORK.flights[0]!
const LAST                  = NETWORK.flights.at(-1)!
const WIDEST                = NETWORK.widest

/**
 * The ring the cycle lands last.
 */
const lastToLand = (cycle: Cycle) => cycle.rings.toSorted((one, other) => one.landing - other.landing).at(-1)!

describe('the cycle as its close begins', () => {
  const closing = Cycle.closing(NETWORK)

  it('stands on the opening lap, the close’s span before the cycle’s end', () => {
    expect([closing.opening, closing.time]).toStrictEqual([true, NETWORK.length - rings.leave])
  })

  it('counts every ring as long since landed, so the page’s settled frame carries on unbroken', () => {
    expect(closing.landed).toHaveLength(NETWORK.ringed.length)
    expect(closing.rings.every(ring => ring.age === Infinity)).toBe(true)
    expect(closing.settled).toBe(NETWORK.ringed.length)
  })

  it('carries every ring off by the cycle’s end, and none before its close', () => {
    expect(closing.leave).toBe(0)
    expect(new Cycle(NETWORK, NETWORK.length - 1e-9).leave).toBeCloseTo(1)
    expect(new Cycle(NETWORK, NETWORK.length - 1e-9, 0).settled).toBe(0)
  })

  it('starts the next lap on the cycle’s first day, with no ring landed', () => {
    const next = closing.advanced(rings.leave / clock.speed + 0.01)
    expect([next.lap, next.opening, next.time < 1, next.landed.length]).toStrictEqual([1, false, true, 0])
    expect(new Cycle(NETWORK, NETWORK.length - 1e-3, 1).advanced(0.01).lap).toBe(2)
  })
})

describe('the close carrying the rings off', () => {
  const stagger       = 2
  const spec          = { ...SETTLING, rings: { ...rings, stagger } }
  const [early, late] = [0.5, NETWORK.length - 1]

  it('begins the close the stagger earlier, so the opening lap starts there', () => {
    expect(Cycle.closing(NETWORK, spec).time).toBe(NETWORK.length - rings.leave - stagger)
  })

  it('carries each ring off in the order it landed, the earliest first', () => {
    const cycle = new Cycle(NETWORK, NETWORK.length - rings.leave - stagger / 2, 1, spec)
    expect([cycle.leaving(early), cycle.leaving(late)]).toStrictEqual([expect.closeTo(1, 1), 0])
  })

  it('carries every ring off by the cycle’s end', () => {
    expect(new Cycle(NETWORK, NETWORK.length - 1e-9, 1, spec).leaving(late)).toBeCloseTo(1, 6)
  })

  it('carries every ring off at once where the close takes no stagger', () => {
    const cycle = new Cycle(NETWORK, NETWORK.length - rings.leave / 2)
    expect([cycle.leaving(early), cycle.leaving(late)]).toStrictEqual([cycle.leave, cycle.leave])
  })
})

describe('each ring’s line read across the loop', () => {
  const after = 0.005

  it('carries the line to a ring landing late in a lap on into the next, once a lap before has drawn it', () => {
    const ring = lastToLand(new Cycle(NETWORK, after, 2))
    expect([ring.line, ring.line < fan.fade]).toStrictEqual([after - ring.landing + NETWORK.length, true])
    expect(lastToLand(new Cycle(NETWORK, after, 1)).line).toBe(after - ring.landing)
  })

  it('sets a line off in the lap before its ring lands early in the next, the opening lap’s close included', () => {
    const before = NETWORK.length - after
    const ring   = new Cycle(NETWORK, before, 0).rings[0]!
    expect([ring.age, ring.line]).toStrictEqual([Infinity, before - ring.landing - NETWORK.length])
  })
})

describe('how long ago a pass flew, read across the loop', () => {
  it('counts the days since a pass flew within a lap, below zero before it flies', () => {
    expect([1, -1].map(off => new Cycle(NETWORK, WIDEST.day + off).flown(WIDEST, 2)))
      .toStrictEqual([1, -1])
  })

  it('counts the first pass as about to fly in the close of the lap before', () => {
    const close = NETWORK.length - (fan.lead - FIRST.day) / 2
    expect(new Cycle(NETWORK, close).flown(FIRST, 2)).toBeCloseTo(close - FIRST.day - NETWORK.length)
  })

  it('carries the last pass into the next lap only once a lap before has drawn it', () => {
    const early = 0.2
    expect(LAST.day + 2 - NETWORK.length).toBeGreaterThan(early)
    expect([new Cycle(NETWORK, early, 2).flown(LAST, 2), new Cycle(NETWORK, early, 1).flown(LAST, 2)])
      .toStrictEqual([early - LAST.day + NETWORK.length, early - LAST.day])
  })

  it('reads every pass as long flown on the opening lap', () => {
    expect(new Cycle(NETWORK, WIDEST.day, 0).flown(WIDEST, 2)).toBe(Infinity)
  })
})

describe('the clock', () => {
  it('runs at its speed while a pass flies near', () => {
    expect(new Cycle(NETWORK, FIRST.day).advanced(0.1).time).toBeCloseTo(FIRST.day + 0.1 * clock.speed)
  })

  it('hurries through a stretch where no pass flies near', () => {
    const quiet = NETWORK.flights.slice(1).map((flight, at) => (flight.day + NETWORK.flights[at]!.day) / 2)
      .find(day => new Cycle(NETWORK, day).quiet)!
    expect(new Cycle(NETWORK, quiet).advanced(0.1).time).toBeCloseTo(quiet + 0.1 * clock.speed * clock.hurry)
  })

  it('reads the cycle as a loop, so the first pass flies near the cycle’s end', () => {
    const end    = NETWORK.length - 0.05
    const looped = NETWORK.length - end + FIRST.day
    const quiet  = (looped + end - LAST.day) / 2
    expect([looped < quiet, end - LAST.day > quiet]).toStrictEqual([true, true])
    expect(new Cycle(NETWORK, end, 1, { ...SETTLING, clock: { ...clock, quiet } }).quiet).toBe(false)
  })
})

describe('the passes and the rings as the cycle runs', () => {
  it('flies each pass once its lines set off, and the cycle’s last before the first sets off', () => {
    expect(new Cycle(NETWORK, LAST.day).flying).toBe(LAST)
    expect(new Cycle(NETWORK, FIRST.day - SETTLING.fan.lead - 1).flying).toBe(LAST)
    expect(new Cycle(NETWORK, LAST.day).next).toBe(FIRST)
  })

  it('names the place the latest ring landed on, and none before the first lands', () => {
    expect(new Cycle(NETWORK, FIRST.day - 0.01).latest).toBeUndefined()
    expect(new Cycle(NETWORK, FIRST.day).latest).toBe(NETWORK.place(FIRST.covers[0]!))
  })

  it.each([
    {
      at   : WIDEST.day - fan.lead / 2,
      is   : WIDEST,
      read : (cycle: Cycle): unknown => cycle.flying,
      said : 'flies the widest pass once its lines set off, half their lead before its day'
    },
    {
      at   : NETWORK.length - rings.leave * 3 / 4,
      is   : expect.closeTo(smoothstep(1 / 4)),
      read : (cycle: Cycle): unknown => cycle.leave,
      said : 'carries the rings off along the close’s curve, a quarter of the way through it'
    },
    {
      at   : FIRST.landing(FIRST.covers.at(-1)!, fan.spread) + 0.01,
      is   : NETWORK.place(FIRST.covers.at(-1)!),
      read : (cycle: Cycle): unknown => cycle.latest,
      said : 'names the first pass’s last place once its ring lands after the second pass’s first'
    }
  ])('$said', ({ at, is, read }) => {
    expect(read(new Cycle(NETWORK, at))).toStrictEqual(is)
  })

  it('counts the rings landed on a place, numbering them out from its first pass', () => {
    const [most] = NETWORK.most
    const own    = new Cycle(NETWORK, 0, 0).rings.filter(ring => ring.place === most)
    expect(own.map(ring => ring.order)).toStrictEqual(own.map((_, at) => at))
    expect([new Cycle(NETWORK, 0, 0).count(most!), new Cycle(NETWORK, 0).count(most!)])
      .toStrictEqual([most!.numbers.length, 0])
  })
})

describe('when each ring lands', () => {
  it('lands each pass’s rings one after another over the fan’s spread from the day it flies', () => {
    const widest = new Cycle(NETWORK, 0).rings.filter(ring => ring.number === WIDEST.number)
    expect(widest.map(ring => ring.landing))
      .toStrictEqual(WIDEST.covers.map(station => WIDEST.landing(station, fan.spread)))
  })
})
