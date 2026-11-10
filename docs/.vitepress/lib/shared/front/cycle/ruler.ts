import * as svg from '@tidemark/kit/drawing'

import { of, opacityOf } from '../../drawing/paint.ts'
import type { Cycle }    from './cycle.ts'
import type { Flight }   from './flight.ts'
import type { Moment }   from './frame.ts'
import type { Network }  from './network.ts'
import * as schemas      from './schemas.ts'

/**
 * One pass's pin at one moment, as the attributes of the marks drawing it: the
 * group under the way it flies, its stem, its dot, and its number beside the
 * number's words.
 */
export interface Pinned {
  dot    : svg.Attributes
  group  : svg.Attributes
  number : number
  stem   : svg.Attributes
  word   : svg.Attributes
}

/**
 * The cycle as a ruler of its days, each pass a pin on the day it flies, those
 * flying north above the rule and those flying south below it, drawn `width`
 * pixels wide in pixels of its own, a lane for the craft its playhead flies
 * standing above the ruler's marks.
 */
export class Ruler {
  readonly width: number

  readonly #crafts  = new Map<string, string>()
  readonly #network : Network
  readonly #spec    : schemas.Ruling
  #ruled?           : string

  constructor(network: Network, width: number, spec: schemas.Ruling = schemas.SETTLING.ruler) {
    this.width    = Math.max(spec.least, width)
    this.#network = network
    this.#spec    = spec
  }

  get box(): svg.Box {
    return [0, 0, this.width, this.#lane + this.#spec.height]
  }

  /**
   * Every mark of the ruler at one moment, beneath the lane and in the paint of
   * the passes' swaths, each pass's pin lit for it, and, while the cycle runs,
   * a ring bursting from each pass's pin as it flies and the playhead at the
   * cycle's day.
   */
  marks(moment: Moment): string {
    const { cycle }          = moment
    const { playhead, rule } = this.#spec
    const running            = cycle
      ? [...this.bursts(cycle).map(burst => svg.el('circle', burst)), playhead.head(this.x(cycle.time), cycle, rule)]
      : []
    return svg.el('g', this.held, [
      this.rule,
      ...this.pins(moment).map(({ dot, group, number, stem, word }) => svg.el('g', group, [
        svg.el('path', stem), svg.el('circle', dot), svg.words(String(number), word)
      ])),
      ...running
    ])
  }

  /**
   * The attributes of the group holding the ruler's marks, beneath the lane and
   * in the paint of the passes' swaths.
   */
  get held(): svg.Attributes {
    return { class: of('cycle-swath'), transform: `translate(0 ${this.#lane})` }
  }

  /**
   * The rule across the cycle, which stands still from frame to frame.
   */
  get rule(): string {
    return this.#ruled ??= this.#rule()
  }

  /**
   * A ring bursting from each pass's pin as it flies, as the attributes of each.
   */
  bursts(cycle: Cycle): svg.Attributes[] {
    const { days, from, grow } = this.#spec.burst
    return this.#network.flights.flatMap(flight => {
      const share = (cycle.time - flight.day) / days
      if (cycle.opening || share < 0 || share >= 1) return []
      const [cx, cy] = this.#stood(flight)
      return [{
        'class'          : `${of('cycle-burst')} ${flight.hue}`,
        'stroke-opacity' : svg.fixed((1 - share) * svg.smoothstep(share * 6), 3),
        'cx'             : svg.fmt(cx),
        'cy'             : svg.fmt(cy),
        'r'              : svg.fmt(from + grow * svg.easeOut(share))
      }]
    })
  }

  /**
   * The craft under the way the pass flying flies, at the rule's start, which a
   * live ruler carries along it by a transform, drawn once for each way.
   */
  craft(cycle: Cycle): string {
    const { hue } = cycle.flying
    const known   = this.#crafts.get(hue)
    if (known !== undefined) return known
    const drawn = this.#spec.playhead.head(0, cycle, this.#spec.rule)
    this.#crafts.set(hue, drawn)
    return drawn
  }

  /**
   * Where a pass's pin stands in the ruler's own box, lane included.
   */
  pin(flight: Flight): svg.Point {
    const [x, y] = this.#stood(flight)
    return [x, y + this.#lane]
  }

  /**
   * Each pass's pin on its stem at one moment, as the attributes of its marks,
   * its number beside it set further out where it stands close to the last pin
   * on its side and that pin's number stands near, so the two numbers stay apart.
   */
  pins(moment: Moment): Pinned[] {
    const { close, named, north, pin, rule, south } = this.#spec
    const last = { north: { at: -Infinity, far: false }, south: { at: -Infinity, far: false } }
    return this.#network.flights.map(flight => {
      const [at, y]    = this.#stood(flight)
      const side       = last[flight.way]
      const far        = at - side.at < close && !side.far
      const out        = far ? named.far : named.near
      const shown      = this.#lit(flight, moment)
      const [from, to] = flight.north ? [north + pin.radius, rule] : [rule, south - pin.radius]
      Object.assign(side, { at, far })
      return {
        number : flight.number,
        group  : { 'class': flight.hue, 'data-pass': flight.number },
        stem   : { class: of('cycle-stem'), d: svg.plumb(at, from, to), opacity: opacityOf((1 + 2 * shown) / 3) },
        dot    : {
          'class'        : of('cycle-pin'),
          'fill-opacity' : opacityOf(shown),
          'cx'           : svg.fmt(at),
          'cy'           : svg.fmt(y),
          'r'            : svg.fmt(pin.radius + pin.grow * shown)
        },
        word: {
          'class'       : of('cycle-number'),
          'opacity'     : opacityOf(0.5 + 0.5 * shown),
          'text-anchor' : 'middle',
          'x'           : svg.fmt(at),
          'y'           : svg.fmt(flight.north ? north - out : south + out + named.cap)
        }
      }
    })
  }

  /**
   * Where a day of the cycle stands along the rule, counting from its start.
   */
  x(day: number): number {
    const { inset } = this.#spec.playhead.craft
    return inset + day / this.#network.length * (this.width - 2 * inset)
  }

  /**
   * How high the lane the craft flies in over the ruler's marks stands.
   */
  get #lane(): number {
    return this.#spec.playhead.craft.lane
  }

  /**
   * How lit a pass's pin stands, from set back at 0 to lit fully at 1: lit
   * where it covers the place a reader points at and set back where it does
   * not, set back before its pass flies and lighting over the `lit.rise` days
   * before it does, or set back until it flies where `lit.rise` is zero,
   * fading to a steady light after and set back again as the cycle's close
   * reaches the day it flew, or at one level while nothing moves.
   */
  #lit(flight: Flight, { cycle, pointed }: Moment): number {
    const { fades, flown, rest, rise, waiting } = this.#spec.lit
    if (pointed) return flight.covers.includes(pointed.station) ? 1 : waiting
    if (!cycle) return rest
    const age = cycle.time - flight.day
    const lit = age < 0 ? rise && svg.smoothstep(1 + age / rise) : flown + (1 - flown) * Math.exp(-age * fades)
    return Math.max(waiting, lit * (1 - cycle.leaving(flight.day)))
  }

  /**
   * The rule across the cycle, a tick on each day and a taller one on each
   * week, with the week's first day named beneath it and the cycle's last day
   * named at its end.
   */
  #rule(): string {
    const { dated, nudge, rule, tick } = this.#spec
    const { days, length }             = this.#network
    const ticks = Array.from({ length: days + 1 }, (_, day) => {
      const at   = this.x(Math.min(day, length))
      const tall = day % 7 === 0
      const half = tall ? tick.tall : tick.short
      const mark = svg.el('path', { class: of('cycle-notch'), d: svg.plumb(at, rule - half, rule + half) })
      if (!tall) return mark
      const [anchor, shift] = day === 0 ? ['start', -nudge] : day === days ? ['end', nudge] : ['middle', 0]
      return mark + svg.words(`Day ${Math.min(day + 1, days)}`, {
        'class'       : of('cycle-day'),
        'text-anchor' : anchor,
        'x'           : svg.fmt(at + shift),
        'y'           : dated
      })
    })
    const whole = svg.el('path', { class: of('cycle-axis'), d: svg.level(rule, this.x(0), this.x(length)) })
    return [whole, ...ticks].join('')
  }

  /**
   * Where a pass's pin stands among the ruler's marks, beneath any lane.
   */
  #stood(flight: Flight): svg.Point {
    return [this.x(flight.day), flight.north ? this.#spec.north : this.#spec.south]
  }
}
