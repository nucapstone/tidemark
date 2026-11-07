import { listed }                   from '../../common/listed.ts'
import { nameOf, type Mark }        from '../../gauges/map/stations.ts'
import { type Place, sitting }      from '../../schedule/schedule.ts'
import { Backdrop }                 from './backdrop.ts'
import type { Cycle }               from './cycle.ts'
import type { Flight }              from './flight.ts'
import type { Lighting }            from './frame.ts'
import { type Stripped, arrow, ringsGlyph, stripped, ticked } from './marks.ts'
import { CYCLE_SAID, type Network } from './network.ts'
import { type Card, SETTLING }      from './schemas.ts'

/**
 * One place in a card's strip, meaning whether it is an anchor and how lit its
 * ring stands, from 0 to 1, the strip lighting it wherever that is above 0.
 */
export interface Cell {
  anchor : boolean
  lit    : number
}

/**
 * A count the card sets in two parts, its value in heavier type ahead of the
 * words it is counted against.
 */
export interface Counted {
  of    : string
  value : string
}

/**
 * Everything the side of the widget says at one moment, slot by slot, in the
 * order a reader takes them: the title over the place pointed at or the whole
 * coast and the line told under it, then the card's band, the pass's number
 * beside its label, the way it flies and its day, the strip of its places and
 * the count beneath it, the place last reached beside its rings, the pass
 * named after it, and the cycle's tally over a tick for each ring, how lit each
 * tick stands in `lit`, from 0 to 1, in the order the cycle flies its passes
 * and each pass reaches its places, over the sea and the light beneath the
 * card in `backdrop`, beside the sentence a screen reader hears of the moment.
 */
export interface Words {
  backdrop  : Backdrop
  band      : string
  cells     : readonly Cell[]
  day       : string
  heard     : string
  label     : string
  last      : string
  lastAs    : string
  lit       : readonly number[]
  next      : string
  nextAs    : string
  north     : boolean | null
  number    : string
  reached   : Counted
  reachedAs : string
  rings     : { count: number, fresh: boolean, kind: Mark }
  tally     : Counted
  title     : string
  told      : string
  way       : string
}

/**
 * The space as wide as a digit, which pads a count to a fixed width in a
 * face whose figures are tabular.
 */
const FIGURE_SPACE = '\u2007'
const ORDINAL      = new Intl.PluralRules('en-US', { type: 'ordinal' })
const SUFFIXES     = { few: 'rd', many: 'th', one: 'st', other: 'th', two: 'nd', zero: 'th' }

const cellOf = (place: Place, lit: number): Cell => ({ anchor: place.kind === 'anchor', lit })

/**
 * The places of a pass lit so far, beside the anchors among them, the places
 * padded to as many digits as the `slots` a strip holds and the anchors lit to
 * as many as the anchors among them take.
 */
function counted(cells: readonly Cell[], slots: number): Counted {
  const anchors = cells.filter(cell => cell.anchor)
  const lit     = anchors.filter(cell => cell.lit > 0).length
  return {
    of    : ` of ${padded(cells.length, slots)} · anchors `
          + `${padded(lit, anchors.length)} of ${anchors.length}`,
    value : padded(cells.filter(cell => cell.lit > 0).length, slots)
  }
}

/**
 * A pass named on one line, its number, the way it flies, and its day, the
 * number padded to the network's highest and the day to the last of the
 * cycle.
 */
const flown = (flight: Flight, network: Network): string =>
  `${padded(flight.number, network.highest)} · ${flight.way} · day ${padded(flight.dated, network.days)}`

/**
 * A count in figures beside a noun as many of it as the count calls for,
 * taking its plural for every count but one.
 */
const numbered = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

/**
 * A count in figures as an ordinal, its suffix the one English writes under
 * the plural rule `Intl.PluralRules` selects for it, as `1st`, `2nd`, `3rd`,
 * or `11th`.
 */
const ordinal = (count: number): string => `${count}${SUFFIXES[ORDINAL.select(count)]}`

/**
 * A count padded with figure spaces to as many digits as `most` takes, so a
 * slot set in tabular figures keeps its width as the count grows to `most`.
 */
const padded = (count: number, most: number): string =>
  String(count).padStart(String(most).length, FIGURE_SPACE)

/**
 * The cycle's tally, `settled` of every ring.
 */
function tally(network: Network, settled: number): Counted {
  const rings = network.ringed.length
  return { of: ` / ${rings} rings`, value: padded(settled, rings) }
}

/**
 * What the line under the title says of a place: its kind, how many passes
 * cover it, and how many times a cycle they come over it.
 */
function told(place: Place): string {
  const covering = place.numbers.length
  const kind     = nameOf(place.kind)
  if (covering === 0) return `${kind} · in the gap of every pass`
  return `${kind} · covered by ${numbered(covering, 'pass', 'passes')}`
       + ` · ${place.perCycle.toFixed(2)} a cycle`
}

/**
 * How many passes fly each way, as words.
 */
const ways = (flights: readonly Flight[]): string =>
  `${flights.filter(one => one.north).length} north, ${flights.filter(one => !one.north).length} south`

/**
 * What the title and the line under it say of the whole coast, and what a
 * screen reader hears of it.
 */
const whole = (network: Network): Pick<Words, 'heard' | 'title' | 'told'> => ({
  heard : CYCLE_SAID,
  title : 'Every gauge on the coast',
  told  : `${network.places.length} places · ${network.covered.length} under a swath`
})

/**
 * What the side of the network's widget says at one moment, at rest, while a
 * reader points at a place, or as the cycle runs, and the drawings its card
 * sets.
 */
export class Said {
  readonly words: Words

  readonly #network : Network
  readonly #spec    : Card

  constructor(network: Network, words: Words, spec: Card = SETTLING.card) {
    this.words    = words
    this.#network = network
    this.#spec    = spec
  }

  /**
   * What the card says as the cycle runs: the pass flying, the places it has
   * reached, each lit as its ring stands, the place a ring last landed on, the
   * pass after it, and the rings settled so far, each ring's tick lit fully as
   * it lands and settling over a day, over the light `lighting` lays, if any.
   */
  static moving(cycle: Cycle, lighting?: Lighting, spec: Card = SETTLING.card): Said {
    const { flying, latest, leave, network, time } = cycle
    const settled = (age: number): number =>
      age < 0 ? 0 : (1 - leave) * Math.max(spec.settled, 1 - (1 - spec.settled) * age)
    const cells   = cycle.ringsOf(flying).map(ring => cellOf(ring.place, settled(ring.age)))
    const rings   = latest ? cycle.count(latest) : 0
    const since   = time - flying.day
    return new Said(network, {
      ...whole(network),
      backdrop  : lighting ? Backdrop.laid(lighting) : new Backdrop(),
      band      : cycle.closes ? 'The cycle closes' : since < spec.settling ? 'Now settling' : 'Last settled',
      cells     : cells,
      day       : `Day ${padded(flying.dated, network.days)} of ${network.days}`,
      label     : 'Pass',
      last      : latest?.title ?? 'None yet this cycle',
      lastAs    : latest ? `Last reached · ${ordinal(rings)} ring` : 'Last reached',
      lit       : cycle.rings.map(({ age }) => settled(age)),
      next      : flown(cycle.next, network),
      nextAs    : 'Next pass',
      north     : flying.north,
      number    : String(flying.number),
      reached   : counted(cells, network.slots),
      reachedAs : 'Gauges',
      rings     : { count: Math.max(1, rings), fresh: true, kind: latest?.kind ?? 'target' },
      tally     : tally(network, cycle.settled),
      way       : flying.north ? 'Northbound' : 'Southbound'
    }, spec)
  }

  /**
   * What the card says of a place a reader points at: the passes covering it,
   * the days they fly, the places sharing a pass with it, the first pass over
   * it, and its own rings.
   */
  static pointing(network: Network, place: Place, spec: Card = SETTLING.card): Said {
    const flights = network.flightsOver(place)
    const rings   = flights.length
    const sharing = network.sharing(place).map(other => cellOf(other, 1))
    const anchors = sharing.filter(cell => cell.anchor).length
    const [first] = flights
    return new Said(network, {
      backdrop  : first ? Backdrop.held(first, network, spec.light.pointed) : new Backdrop(),
      band      : 'Pointed at',
      cells     : sharing,
      day       : first ? `Day ${flights.map(flight => flight.dated).join(' · ')}` : 'In the gap',
      heard     : sitting(place),
      label     : 'Passes',
      last      : place.title,
      lastAs    : `${nameOf(place.kind)} · ${numbered(rings, 'ring', 'rings')} a cycle`,
      lit       : network.ringed.map(other => Number(other === place)),
      next      : first ? flown(first, network) : 'none',
      nextAs    : 'First pass',
      north     : null,
      number    : String(rings),
      reached   : { of: ` gauges · anchors ${anchors}`, value: padded(sharing.length, network.slots) },
      reachedAs : 'Sharing',
      rings     : { count: rings, fresh: false, kind: place.kind },
      tally     : tally(network, rings),
      title     : place.title,
      told      : told(place),
      way       : first ? ways(flights) : 'No pass covers it'
    }, spec)
  }

  /**
   * What the card says while nothing moves: every pass of the cycle, the pass
   * covering the most places, the places most passes cover, the first pass,
   * and every ring.
   */
  static resting(network: Network, spec: Card = SETTLING.card): Said {
    const cells  = network.coveredBy(network.widest).map(place => cellOf(place, spec.settled))
    const [most] = network.most as [Place, ...Place[]]
    return new Said(network, {
      ...whole(network),
      backdrop  : Backdrop.held(network.widest, network, spec.light.rest),
      band      : `One cycle of ${network.days} days`,
      cells     : cells,
      day       : `Every ${network.days} days`,
      label     : 'Passes',
      last      : listed(network.most.map(place => place.title)),
      lastAs    : `Most covered · ${numbered(most.numbers.length, 'ring', 'rings')}`,
      lit       : network.ringed.map(() => spec.settled),
      next      : flown(network.flights[0]!, network),
      nextAs    : 'First pass',
      north     : null,
      number    : String(network.flights.length),
      reached   : counted(cells, network.slots),
      reachedAs : 'Most',
      rings     : { count: most.numbers.length, fresh: false, kind: most.kind },
      tally     : tally(network, network.ringed.length),
      way       : ways(network.flights)
    }, spec)
  }

  /**
   * The arrow beside the pass's number, or nothing where the card names no
   * one pass.
   */
  get arrow(): string {
    return this.words.north === null ? '' : arrow(this.words.north)
  }

  /**
   * The place's rings as the card draws them beside its name.
   */
  get glyph(): string {
    const { count, fresh, kind } = this.words.rings
    return ringsGlyph(kind, count, fresh)
  }

  /**
   * How high the card's ticks stand, beside the attributes of each ring's tick.
   */
  get ticked(): { height: number, marks: ReturnType<typeof ticked> } {
    return { height: this.#spec.ticks, marks: ticked(this.words.lit, this.#network.flights, this.#spec) }
  }

  /**
   * The strip of the card's places as the attributes of its marks, a slot for as
   * many as any moment names, inside the ids under `id`.
   */
  stripped(id: string): Stripped {
    return stripped(this.words.cells, this.#network.slots, id, this.#spec)
  }
}
