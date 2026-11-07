import * as svg from '@tidemark/kit/drawing'

import { SETTLING, type Tracing } from './schemas.ts'

/**
 * How many chords a line's bow is measured by.
 */
const CHORDS = 16

/**
 * A coordinate as the line's path writes it.
 */
const place = (value: number): string => svg.fixed(value, 3)

/**
 * The line a pass runs from its pin to one ring, one path bowing flat out of the
 * pin, rising into the side of the ring nearest the pin on the circle's tangent,
 * and going on around the circle. Its head slows into the ring to the pace it
 * draws the ring at, its tail follows along the head's own track and stops where
 * the ring begins, and the stroke slims to the ring's weight and takes the ring's
 * ink by the moment the head arrives, so the ring it leaves matches the one the
 * plate stands in its place.
 */
export class Trace {
  readonly #from   : svg.Point
  readonly #length : number
  readonly #near   : svg.Point
  readonly #pace   : number
  readonly #radius : number
  readonly #round  : number
  readonly #side   : number
  readonly #spec   : Tracing

  constructor(from: svg.Point, center: svg.Point, radius: number, spec: Tracing = SETTLING.trace) {
    this.#side   = from[0] >= center[0] ? 1 : -1
    this.#from   = from
    this.#near   = [center[0] + this.#side * radius, center[1]]
    this.#radius = radius
    this.#round  = svg.TAU * radius
    this.#spec   = spec
    this.#length = this.#bowed
    this.#pace   = Math.min(this.#length, this.#round / spec.draw * spec.lead)
  }

  /**
   * The share of the way from setting off to arriving the head stands at `age`
   * days from the ring's landing, one once it has arrived.
   */
  run(age: number): number {
    return svg.clamp((age + this.#spec.lead) / this.#spec.lead)
  }

  /**
   * The stroke's width at `age` days from the ring's landing.
   */
  width(age: number): number {
    const { ringed, weight } = this.#spec
    return svg.lerp(weight, ringed, svg.smoothstep(this.run(age)))
  }

  /**
   * How far along the path the head stands `age` days from the ring's landing.
   */
  reach(age: number): number {
    const { draw, lead } = this.#spec
    if (age >= 0) return this.#length + this.#round * age / draw
    const run = (age + lead) / lead
    return run <= 0 ? 0 : this.#pace * run + (this.#length - this.#pace) * (1 - (1 - run) ** 2)
  }

  /**
   * How far the stroke stands from the hue it sets off in to the ring's ink,
   * `age` days from the ring's landing, one once it has taken the ring's ink.
   */
  ink(age: number): number {
    const { inking } = this.#spec
    return svg.smoothstep((this.run(age) - inking) / (1 - inking))
  }

  /**
   * What the line's path carries `age` days from the ring's landing, `leave` of
   * the way through being carried off by the cycle's close, its dashes counted
   * where the whole path measures `measure`.
   */
  at(age: number, leave: number, measure = 1): svg.Attributes {
    const head  = this.reach(age)
    const tail  = Math.min(this.#length, this.reach(age - this.#spec.trail))
    const share = measure / this.whole
    return {
      'd'                 : this.#path,
      'opacity'           : svg.fixed(1 - leave, 3),
      'stroke-dasharray'  : `${svg.fixed((head - tail) * share, 5)} ${svg.fmt(3 * measure)}`,
      'stroke-dashoffset' : svg.fixed(-tail * share, 5),
      'stroke-width'      : svg.fixed(this.width(age), 3),
      'style'             : `--tm-trace-ink: ${svg.percent(this.ink(age))}`
    }
  }

  /**
   * How long the whole path runs, from the pin around the ring.
   */
  get whole(): number {
    return this.#length + this.#round
  }

  /**
   * The length of the bow from the pin to the ring's side, by its chords.
   */
  get #bowed(): number {
    const [fromX, fromY] = this.#from
    const [toX, toY]     = this.#near
    let length           = 0
    let [x, y]           = this.#from
    for (let chord = 1; chord <= CHORDS; chord += 1) {
      const share = chord / CHORDS
      const nextX = fromX + (toX - fromX) * share * share
      const nextY = fromY + (toY - fromY) * (2 * share - share * share)
      length += Math.hypot(nextX - x, nextY - y)
      x = nextX
      y = nextY
    }
    return length
  }

  /**
   * The bow and the two half circles of the ring, the second closing it.
   */
  get #path(): string {
    const [fromX, fromY] = this.#from
    const [x, y]         = this.#near
    const arc            = `A${place(this.#radius)} ${place(this.#radius)} 0 1 ${this.#side > 0 ? 0 : 1}`
    const opposite       = x - 2 * this.#side * this.#radius
    return `M${place(fromX)} ${place(fromY)} Q${place(x)} ${place(fromY)} ${place(x)} ${place(y)} `
         + `${arc} ${place(opposite)} ${place(y)} ${arc} ${place(x)} ${place(y)}`
  }
}
