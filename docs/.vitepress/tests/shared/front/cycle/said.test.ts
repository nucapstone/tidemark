import { describe, expect, it } from 'vitest'

import { listed }              from '../../../../lib/shared/common/listed.ts'
import { Backdrop }            from '../../../../lib/shared/front/cycle/backdrop.ts'
import { Cycle }               from '../../../../lib/shared/front/cycle/cycle.ts'
import { CYCLE_SAID, Network } from '../../../../lib/shared/front/cycle/network.ts'
import { Said }                from '../../../../lib/shared/front/cycle/said.ts'
import { SETTLING }            from '../../../../lib/shared/front/cycle/schemas.ts'
import { nameOf }              from '../../../../lib/shared/gauges/map/stations.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'
import { QUIET, lightingAt }   from '../../../common/front/cycle.ts'

const NETWORK = new Network()
const FIGURE  = ' '
const BAR     = schedule.placeOf('NWLON_8413320')
const GAPPED  = NETWORK.gapped[0]!
const RINGS   = NETWORK.ringed.length
const FIRST   = NETWORK.flights[0]!
const SECOND  = NETWORK.flights[1]!
const NUMBERS = NETWORK.flights.map(one => one.number)
const HIGHEST = Math.max(...NUMBERS)
/**
 * Every place on the coast as many times over as takes the widest pass past
 * 99 places, and so the cycle past 99 rings, each copy under a key of its own.
 */
const CROWDED = new Network(Array.from({ length: Math.ceil(100 / NETWORK.widest.covers.length) }, (_, copy) =>
  schedule.PLACES.map(place => ({ ...place, station: `${place.station}-${copy}` }))).flat())
/**
 * The coast beside the crowded copy of it, the two networks the card's
 * widths are held across.
 */
const COASTS = [
  { network: NETWORK, title: 'the coast' },
  { network: CROWDED, title: 'a coast whose widest pass covers more than 99 places' }
]
/**
 * Bar Harbor under every pass number covering any place on the coast, more
 * pass numbers than cover any place the schedule holds.
 */
const WIDENED = { ...BAR, numbers: NUMBERS }
const WIDE    = new Network(schedule.PLACES.map(place => place === BAR ? WIDENED : place))

/**
 * The one width a slot padded to `count` keeps, as a set to hold the widths a
 * cycle's moments take against.
 */
const digits = (count: number): Set<number> => new Set([String(count).length])

/**
 * `count` padded with figure spaces to as many digits as `most` takes, so the
 * card's numerals keep one width.
 */
const padded = (count: number, most: number): string => String(count).padStart(String(most).length, FIGURE)

describe('the card while nothing moves', () => {
  const { words } = Said.resting(NETWORK)

  it('counts every pass of the cycle, each way, and every ring settled', () => {
    expect([words.band, words.label, words.number, words.day])
      .toStrictEqual(['One cycle of 21 days', 'Passes', String(NETWORK.flights.length), 'Every 21 days'])
    expect(words.way).toBe(`${NETWORK.flights.filter(one => one.north).length} north, `
      + `${NETWORK.flights.filter(one => !one.north).length} south`)
    expect(words.tally).toStrictEqual({ of: ` / ${RINGS} rings`, value: String(RINGS) })
  })

  it('fills the strip with the pass covering the most places, and names the places most passes cover', () => {
    expect(words.cells).toHaveLength(NETWORK.widest.covers.length)
    expect(words.cells.every(cell => cell.lit > 0)).toBe(true)
    expect(words.last).toBe(listed(NETWORK.most.map(place => place.title)))
    expect(words.lastAs).toBe(`Most covered · ${NETWORK.most[0]!.numbers.length} rings`)
    expect(words.next)
      .toBe(`${padded(FIRST.number, HIGHEST)} · ${FIRST.way} · day ${padded(FIRST.dated, NETWORK.days)}`)
  })

  it('stands every tick at one level, and draws no arrow beside the count', () => {
    expect(new Set(words.lit)).toStrictEqual(new Set([SETTLING.card.settled]))
    expect(Said.resting(NETWORK).arrow).toBe('')
  })

  it('names the whole coast above the card, and tells a screen reader what the drawing shows', () => {
    const told = `${NETWORK.places.length} places · ${NETWORK.covered.length} under a swath`
    expect([words.title, words.told, words.heard]).toStrictEqual(['Every gauge on the coast', told, CYCLE_SAID])
  })
})

describe('the card for a place pointed at', () => {
  it('counts the passes covering it, the days they fly, and the places sharing one with it', () => {
    const { words } = Said.pointing(NETWORK, BAR)
    const flights   = NETWORK.flightsOver(BAR)
    expect([words.band, words.number, words.day, words.reachedAs])
      .toStrictEqual(['Pointed at', String(flights.length), `Day ${flights.map(one => one.dated).join(' · ')}`, 'Sharing'])
    expect(words.cells).toHaveLength(NETWORK.sharing(BAR).length)
    expect(words.reached.value).toBe(padded(NETWORK.sharing(BAR).length, NETWORK.slots))
    expect([words.title, words.told, words.heard]).toStrictEqual([
      BAR.title,
      `Anchor · covered by ${BAR.numbers.length} passes · ${BAR.perCycle.toFixed(2)} a cycle`,
      schedule.sitting(BAR)
    ])
  })

  it.each(COASTS)(
    'pads the count sharing a pass with any place on $title to one width', ({ network }) => {
      expect(new Set(network.places.map(place => Said.pointing(network, place).words.reached.value.length)))
        .toStrictEqual(digits(network.slots))
    })

  it('lights its own rings’ ticks and no other', () => {
    const { lit } = Said.pointing(NETWORK, BAR).words
    expect(lit.filter(Boolean)).toHaveLength(BAR.numbers.length)
    expect(NETWORK.ringed.filter((_, at) => lit[at] === 1)).toStrictEqual(NETWORK.ringed.filter(place => place === BAR))
  })

  it('speaks of one pass and one ring in the singular', () => {
    const once      = NETWORK.places.find(place => place.numbers.length === 1)!
    const { words } = Said.pointing(NETWORK, once)
    expect([words.told.split(' · ')[1], words.lastAs.split(' · ')[1]])
      .toStrictEqual(['covered by 1 pass', '1 ring a cycle'])
  })

  it.each(NETWORK.places.map(place => ({ place, title: place.title })))(
    'counts the passes over $title in words the card holds', ({ place }) => {
      expect(JSON.stringify(Said.pointing(NETWORK, place).words)).not.toContain('undefined')
    })

  it('says a place in the gap of every pass has no pass and no first one', () => {
    const { words } = Said.pointing(NETWORK, GAPPED)
    expect([words.number, words.way, words.day, words.next, words.lastAs]).toStrictEqual([
      '0', 'No pass covers it', 'In the gap', 'none', `${nameOf(GAPPED.kind)} · 0 rings a cycle`
    ])
    expect(words.told).toMatch(/· in the gap of every pass$/u)
  })
})

describe('the card as the cycle runs', () => {
  it('names the pass flying, the way it flies, and its day, beside the arrow pointing that way', () => {
    const said = Said.moving(new Cycle(NETWORK, SECOND.day))
    expect([said.words.label, said.words.number, said.words.way])
      .toStrictEqual(['Pass', String(SECOND.number), `${SECOND.way[0]!.toUpperCase()}${SECOND.way.slice(1)}bound`])
    expect(said.words.day).toBe(`Day ${padded(SECOND.dated, NETWORK.days)} of 21`)
    expect(said.arrow).toContain('tr-cycle-arrow')
  })

  it('says the pass is settling as it flies, settled after, and the cycle closing at its end', () => {
    const band  = (time: number) => Said.moving(new Cycle(NETWORK, time)).words.band
    const third = NETWORK.flights[2]!
    expect(third.day - SECOND.day).toBeGreaterThan(SETTLING.card.settling + SETTLING.front.lead)
    expect([band(FIRST.day), band(third.day - SETTLING.front.lead - 0.01), band(NETWORK.length - 0.1)])
      .toStrictEqual(['Now settling', 'Last settled', 'The cycle closes'])
    expect(Said.moving(Cycle.closing(NETWORK)).words.band).toBe('The cycle closes')
  })

  it('names the place last reached by its ring, and none before the first lands', () => {
    const [ring] = new Cycle(NETWORK, 0).rings.toSorted((one, other) => one.landing - other.landing)
    const before = Said.moving(new Cycle(NETWORK, ring!.landing - 0.01)).words
    const after  = Said.moving(new Cycle(NETWORK, ring!.landing)).words
    expect([before.last, before.lastAs]).toStrictEqual(['None yet this cycle', 'Last reached'])
    expect([after.last, after.lastAs]).toStrictEqual([ring!.place.title, 'Last reached · 1st ring'])
  })

  it('draws the ring that has just landed heavier beside the place last reached', () => {
    expect(Said.moving(new Cycle(NETWORK, FIRST.day)).glyph).toContain('tr-cycle-fresh')
  })
})

describe('what the card counts as the cycle runs', () => {
  it('names the pass after the one flying, and counts the places and the anchors it has reached', () => {
    const cycle     = new Cycle(NETWORK, FIRST.day + 0.3)
    const { words } = Said.moving(cycle)
    const places    = padded(NETWORK.coveredBy(FIRST).length, NETWORK.slots)
    const landed    = cycle.landed.filter(ring => ring.number === FIRST.number).map(ring => ring.place)
    expect(words.next)
      .toBe(`${padded(SECOND.number, HIGHEST)} · ${SECOND.way} · day ${padded(SECOND.dated, NETWORK.days)}`)
    expect(words.reached.value).toBe(padded(landed.length, NETWORK.slots))
    const anchors   = NETWORK.coveredBy(FIRST).filter(place => place.kind === 'anchor')
    const reached   = anchors.filter(place => landed.includes(place))
    expect(words.reached.of)
      .toBe(` of ${places} · anchors ${padded(reached.length, anchors.length)} of ${anchors.length}`)
  })

  it('lights a ring’s tick fully as it lands, settles it over a day, and leaves the rest dark', () => {
    const { landing } = new Cycle(NETWORK, 0).rings[0]!
    const { lit }     = Said.moving(new Cycle(NETWORK, landing + 2)).words
    expect(lit[0]).toBeCloseTo(SETTLING.card.settled)
    expect(lit.at(-1)).toBe(0)
    expect(Said.moving(new Cycle(NETWORK, landing)).words.lit[0]).toBe(1)
  })

  it('dims a settled ring’s tick to half its light halfway through the close', () => {
    const halfway = NETWORK.length - SETTLING.rings.leave / 2
    expect(Said.moving(new Cycle(NETWORK, halfway)).words.lit[0]).toBeCloseTo(SETTLING.card.settled / 2)
  })

  it.each(COASTS)(
    'pads every count on $title to one width, so the card holds still as the counts grow', ({ network }) => {
      const counts = network.flights.map(flight => Said.moving(new Cycle(network, flight.day + 1)).words)
      expect(new Set(counts.map(words => words.tally.value.length)))
        .toStrictEqual(digits(network.ringed.length))
      expect(new Set(counts.map(words => words.reached.value.length))).toStrictEqual(digits(network.slots))
      expect(new Set(counts.map(words => words.next.length))).toStrictEqual(new Set([counts[0]!.next.length]))
    })

  it.each(COASTS)(
    'keeps the count of a pass’s places on $title one width while the pass lights them', ({ network }) => {
      const times  = Array.from({ length: Math.ceil(network.length * 20) }, (_, at) => at / 20)
      const flying = Map.groupBy(times.map(time => new Cycle(network, time)), cycle => cycle.flying.number)
      expect([...flying.values()]
        .map(cycles => new Set(cycles.map(cycle => Said.moving(cycle).words.reached.of.length)))
        .filter(lengths => lengths.size > 1)).toStrictEqual([])
    })
})

describe('the card for a place more passes cover than any on the coast', () => {
  const rings = new Cycle(WIDE, 0).rings
    .filter(ring => ring.place.station === BAR.station)
    .toSorted((one, other) => one.landing - other.landing)

  it('counts every pass over it in figures, more passes than cover any place the schedule holds', () => {
    const covering = WIDENED.numbers.length
    expect(covering).toBeGreaterThan(Math.max(...NETWORK.places.map(place => place.numbers.length)))
    expect(Said.pointing(WIDE, WIDE.place(BAR.station)).words.told)
      .toBe(`Anchor · covered by ${covering} passes · ${BAR.perCycle.toFixed(2)} a cycle`)
    expect(Said.resting(WIDE).words.lastAs).toBe(`Most covered · ${covering} rings`)
  })

  it.each([
    { ordinal: '1st', ring: 1 },
    { ordinal: '2nd', ring: 2 },
    { ordinal: '3rd', ring: 3 },
    { ordinal: '4th', ring: 4 },
    { ordinal: '5th', ring: 5 }
  ])('names its ring $ring the $ordinal as it lands', ({ ordinal, ring }) => {
    const { words } = Said.moving(new Cycle(WIDE, rings[ring - 1]!.landing))
    expect([words.last, words.lastAs]).toStrictEqual([BAR.title, `Last reached · ${ordinal} ring`])
  })
})

describe('the strip and the sea beneath the card', () => {
  const { light, settled } = SETTLING.card

  it('lays the widest pass at rest, every place it covers settled', () => {
    const { backdrop, cells } = Said.resting(NETWORK).words
    expect([backdrop.passes, new Set(cells.map(cell => cell.lit))])
      .toStrictEqual([Backdrop.held(NETWORK.widest, NETWORK, light.rest).passes, new Set([settled])])
  })

  it('lays the first pass over a place pointed at, and none over a place in the gap', () => {
    const [first] = NETWORK.flightsOver(BAR)
    expect(Said.pointing(NETWORK, BAR).words.backdrop.passes)
      .toStrictEqual(Backdrop.held(first!, NETWORK, light.pointed).passes)
    expect(Said.pointing(NETWORK, GAPPED).words.backdrop.passes).toStrictEqual([])
  })

  it('lights each place as its ring lands, and settles each once the pass’s rings have settled', () => {
    const [ring] = new Cycle(NETWORK, 0).rings.toSorted((one, other) => one.landing - other.landing)
    const [landing, quiet] = [ring!.landing, QUIET].map(time => Said.moving(new Cycle(NETWORK, time)).words.cells)
    const lit = quiet!.filter(cell => cell.lit > 0).map(cell => cell.lit)
    expect(Math.max(...landing!.map(cell => cell.lit))).toBe(1)
    expect([lit.length > 0, new Set(lit)]).toStrictEqual([true, new Set([settled])])
  })

  it('lays the light the plate lays beneath the card as the cycle runs, and none without it', () => {
    const lighting = lightingAt(FIRST.day + 0.2)
    expect([Said.moving(lighting.cycle, lighting), Said.moving(lighting.cycle)].map(said => said.words.backdrop.passes))
      .toStrictEqual([Backdrop.laid(lighting).passes, []])
  })
})
