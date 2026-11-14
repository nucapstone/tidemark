import { PLACES, type Place } from './schedule.ts'

/**
 * Every place a pass covers, from west to east along the coast.
 */
export const COVERED: readonly Place[] = PLACES.filter(place => place.numbers.length > 0)
const STATIONS = new Map(COVERED.map(place => [place.station, place]))
export const isAnchor = (place: Place): boolean => place.kind === 'anchor'
/**
 * The anchors a pass covers. Wells takes its retired mark and checks nothing,
 * since NOAA removed it before the first pass the fetch kept.
 */
export const ANCHORS: readonly Place[] = COVERED.filter(isAnchor)
export const RETIRED: readonly Place[] = COVERED.filter(place => place.kind === 'retired')
export const TARGETS: readonly Place[] = COVERED.filter(place => place.kind === 'target')
export const NUMBERS: readonly number[] = [...new Set(COVERED.flatMap(place => place.numbers))].toSorted((one, other) => one - other)

/**
 * The place standing at `station`.
 */
export const placeAt = (station: string): Place => STATIONS.get(station)!

const ON = new Map(NUMBERS.map(number => [number, COVERED.filter(place => place.numbers.includes(number))]))

/**
 * Every place a pass number covers.
 */
const on = (number: number): readonly Place[] => ON.get(number)!
const anchorsOn = (number: number): readonly Place[] => on(number).filter(isAnchor)

/**
 * An anchor a target shares passes with, and those passes.
 */
export interface Tie {
  anchor : Place
  passes : readonly number[]
}

/**
 * An anchor one shared pass away, meaning the pass of the target's that reaches
 * a gauge, that gauge, and the other pass of the gauge's that covers the anchor.
 */
export interface Route {
  anchor  : Place
  onward  : number
  pass    : number
  through : Place
}

/**
 * Everything a place reaches through the passes that cover it, walked out one
 * tie at a time, where a place stands an even number of ties out and a pass an
 * odd number.
 *
 * Args:
 *   place: The place held.
 */
export class Reached {
  readonly far    : readonly Route[]
  readonly near   : readonly Tie[]
  readonly onward : readonly number[]
  readonly place  : Place
  readonly passes : readonly number[]

  readonly #ties = new Map<number | string, number>()

  constructor(place: Place) {
    this.place  = place
    this.passes = place.numbers
    this.#walk()
    this.near   = this.#anchorsAt(2).map(anchor => ({ anchor, passes: anchor.numbers.filter(number => this.passes.includes(number)) }))
    this.onward = NUMBERS.filter(number => this.ties(number) === 3)
    this.far    = this.#anchorsAt(4).map(anchor => this.#routeTo(anchor))
  }

  get alone(): boolean {
    return this.passes.length === 1
  }

  /**
   * How many ties out a place, under its key, or a pass, under its number,
   * stands from the place held.
   */
  ties(node: number | string): number {
    return this.#ties.get(node) ?? Number.POSITIVE_INFINITY
  }

  /** The other anchors standing `ties` out from the place held. */
  #anchorsAt(ties: number): Place[] {
    return ANCHORS.filter(anchor => anchor !== this.place && this.ties(anchor.station) === ties)
  }

  #routeTo(anchor: Place): Route {
    const onward  = anchor.numbers.find(number => this.ties(number) === 3)!
    const through = on(onward).find(place => this.ties(place.station) === 2)!
    const pass    = through.numbers.find(number => this.ties(number) === 1)!
    return { anchor, onward, pass, through }
  }

  #walk(): void {
    let edge: (number | string)[] = [this.place.station]
    let ties                      = 0
    this.#ties.set(this.place.station, 0)
    while (edge.length > 0) {
      ties += 1
      const next = edge.flatMap((node): readonly (number | string)[] => typeof node === 'number'
        ? on(node).map(place => place.station)
        : placeAt(node).numbers)
      edge = [...new Set(next)].filter(node => !this.#ties.has(node))
      for (const node of edge) this.#ties.set(node, ties)
    }
  }
}

const REACHED = new Map(COVERED.map(place => [place.station, new Reached(place)]))

export const reachedOf = (place: Place): Reached => REACHED.get(place.station)!
/**
 * The place the lattice opens on, the gauge whose one pass number crosses no anchor.
 */
export const OPENING: Place = TARGETS.find(place => reachedOf(place).alone && reachedOf(place).near.length === 0)!

/**
 * A place's name at the longest form that fits `room` characters, cutting first
 * the words after an "at", then falling back on the town, and last on as many of
 * the name's opening words as fit.
 */
export function named(place: Place, room = Number.POSITIVE_INFINITY): string {
  const short = place.title.split(' at ')[0]!
  const forms = [place.title, short, place.locality ?? short]
  const found = forms.find(form => form.length <= room)
  if (found) return found
  const words = forms.at(-1)!.split(' ')
  while (words.length > 1 && words.join(' ').length > room) words.pop()
  return words.join(' ')
}

/**
 * A place's name without the words after an "at".
 */
const shortOf = (place: Place): string => place.title.split(' at ')[0]!
/**
 * The places under each shortened name, so a shared one never stands alone.
 */
const SHARED = Map.groupBy(PLACES, shortOf)

/**
 * A place's name at the longest form that fits `room` characters, keeping its
 * town beside a shortened name so two places on one river stay apart, and
 * falling to the town alone where a shortened name is shared, then to the
 * forms `named` cuts.
 */
export function namedApart(place: Place, room: number): string {
  const short = shortOf(place)
  const town  = place.locality ?? (place.title.includes(' at ') ? place.title.split(' at ').at(-1)! : null)
  const forms = [place.title, town && !short.includes(town) ? `${short}, ${town}` : null, SHARED.get(short)!.length === 1 ? short : null, town]
  return forms.find((form): form is string => !!form && form.length <= room) ?? named(place, room)
}

const listed = (places: readonly string[]): string =>
  places.length < 2 ? places.join('') : `${places.slice(0, -1).join(', ')} and ${places.at(-1)}`

/**
 * The pass numbers in a sentence.
 */
const passesSaid = (numbers: readonly number[]): string =>
  numbers.length === 1 ? `Pass ${numbers[0]}` : `Passes ${listed(numbers.map(String))}`

/**
 * What a place's passes reach, in a sentence or two.
 */
export function said(reached: Reached): string {
  const crossed = reached.near.length > 0
    ? `${reached.alone ? 'crosses' : 'cross'} ${listed(reached.near.map(tie => named(tie.anchor, 14)))}.`
    : `${reached.alone ? 'crosses' : 'cross'} no anchor.`
  const away = reached.far.length > 0
    ? ` One shared pass away: ${listed(reached.far.map(route => named(route.anchor, 14)))}.`
    : ''
  return `${passesSaid(reached.passes)} ${crossed}${away}`
}

/**
 * What a pass number covers, in a sentence.
 */
export function passSaid(number: number): string {
  const anchors = anchorsOn(number)
  const covers  = `Pass ${number} covers ${on(number).length} ${on(number).length === 1 ? 'place' : 'places'}`
  return anchors.length > 0
    ? `${covers}, ${anchors.length === 1 ? 'one an anchor' : `${anchors.length} of them anchors`}: ${listed(anchors.map(anchor => named(anchor, 14)))}.`
    : `${covers} and crosses no anchor.`
}
