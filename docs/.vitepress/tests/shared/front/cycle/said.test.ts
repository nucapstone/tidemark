import { describe, expect, it } from 'vitest'

import { Cycle }               from '../../../../lib/shared/front/cycle/cycle.ts'
import { CYCLE_SAID, Network } from '../../../../lib/shared/front/cycle/network.ts'
import { Said }                from '../../../../lib/shared/front/cycle/said.ts'
import { SETTLING }            from '../../../../lib/shared/front/cycle/schemas.ts'
import { nameOf }              from '../../../../lib/shared/gauges/stations.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'

const NETWORK = new Network()
const FIGURE  = ' '
const BAR     = schedule.placeOf('NWLON_8413320')
const GAPPED  = NETWORK.gapped[0]!
const RINGS   = NETWORK.ringed.length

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
    expect(words.cells.every(cell => cell.on)).toBe(true)
    expect(words.last).toBe(new Intl.ListFormat('en-US').format(NETWORK.most.map(place => place.title)))
    expect(words.lastAs).toBe('Most covered · four rings')
    const [first] = NETWORK.flights
    expect(words.next).toBe(`${String(first!.number).padStart(3, FIGURE)} · ${first!.way} · day ${FIGURE}1`)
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
    expect([words.title, words.told, words.heard]).toStrictEqual([
      BAR.title, `Anchor · covered by three passes · ${BAR.perCycle.toFixed(2)} a cycle`, schedule.sitting(BAR)
    ])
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
      .toStrictEqual(['covered by one pass', '1 ring a cycle'])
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
  const [first, second] = NETWORK.flights as [Network['flights'][number], Network['flights'][number]]

  it('names the pass flying, the way it flies, and its day, beside the arrow pointing that way', () => {
    const said = Said.moving(new Cycle(NETWORK, second.day))
    expect([said.words.label, said.words.number, said.words.way])
      .toStrictEqual(['Pass', String(second.number), `${second.way[0]!.toUpperCase()}${second.way.slice(1)}bound`])
    expect(said.words.day).toBe(`Day ${String(second.dated).padStart(2, FIGURE)} of 21`)
    expect(said.arrow).toContain('tm-cycle-arrow')
  })

  it('says the pass is settling as it flies, settled after, and the cycle closing at its end', () => {
    const band  = (time: number) => Said.moving(new Cycle(NETWORK, time)).words.band
    const third = NETWORK.flights[2]!
    expect(third.day - second.day).toBeGreaterThan(SETTLING.card.settling + SETTLING.fan.lead)
    expect([band(first.day), band(third.day - SETTLING.fan.lead - 0.01), band(NETWORK.length - 0.1)])
      .toStrictEqual(['Now settling', 'Last settled', 'The cycle closes'])
  })

  it('names the place last reached by its ring, and none before the first lands', () => {
    const before = Said.moving(new Cycle(NETWORK, first.day - 0.01)).words
    const after  = Said.moving(new Cycle(NETWORK, first.day)).words
    expect([before.last, before.lastAs]).toStrictEqual(['None yet this cycle', 'Last reached'])
    expect([after.last, after.lastAs])
      .toStrictEqual([NETWORK.place(first.covers[0]!).title, 'Last reached · first ring'])
  })

  it('lights a ring’s tick fully as it lands, settles it over a day, and leaves the rest dark', () => {
    const { lit } = Said.moving(new Cycle(NETWORK, first.day + 2)).words
    expect(lit[0]).toBeCloseTo(SETTLING.card.settled)
    expect(lit.at(-1)).toBe(0)
    expect(Said.moving(new Cycle(NETWORK, first.day)).words.lit[0]).toBe(1)
  })

  it('pads every count to a fixed width, so the card never moves as the counts grow', () => {
    const counts = NETWORK.flights.map(flight => Said.moving(new Cycle(NETWORK, flight.day + 1)).words)
    expect(new Set(counts.map(words => words.tally.value.length))).toStrictEqual(new Set([2]))
    expect(new Set(counts.map(words => words.next.length))).toStrictEqual(new Set([counts[0]!.next.length]))
  })
})
