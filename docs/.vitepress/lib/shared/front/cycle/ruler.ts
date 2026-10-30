import * as svg                from '@tidemark/kit/drawing'
import { easeOut, smoothstep } from '@tidemark/kit/drawing'

import { satellite }    from './craft.ts'
import type { Cycle }   from './cycle.ts'
import type { Flight }  from './flight.ts'
import type { Moment }  from './frame.ts'
import type { Network } from './network.ts'
import * as schemas     from './schemas.ts'

/**
 * The cycle as a ruler of its days, each pass a pin on the day it flies, those
 * flying north above the rule and those flying south below it, drawn `width`
 * pixels wide in pixels of its own. Where its playhead flies the craft over
 * the ruler, a lane for the craft stands above the ruler's marks.
 */
export class Ruler {
  readonly width: number

  readonly #network : Network
  readonly #spec    : schemas.Ruling

  constructor(network: Network, width: number, spec: schemas.Ruling = schemas.SETTLING.ruler) {
    this.width    = Math.max(spec.least, width)
    this.#network = network
    this.#spec    = spec
  }

  get box(): svg.Box {
    return [0, 0, this.width, this.#lane + this.#spec.height]
  }

  /**
   * Every mark of the ruler at one moment, each pass's pin lit for it, and,
   * while the cycle runs, the playhead at its day and a ring bursting from each
   * pass's pin as it flies. Beneath a lane, the marks stand aloft, where each
   * pass's number takes a halo the craft's lines pass behind.
   */
  marks({ cycle, pointed }: Moment): string {
    const running = cycle ? [...this.#bursts(cycle), ...this.#head(cycle)] : []
    const marks   = [this.#rule(), ...this.#pins(flight => this.#lit(flight, { cycle, pointed })), ...running]
    if (!this.#lane) return marks.join('')
    return svg.el('g', { class: 'tm-cycle-aloft', transform: `translate(0 ${this.#lane})` }, marks)
  }

  /**
   * Where a pass's pin stands in the ruler's box.
   */
  pin(flight: Flight): svg.Point {
    const [x, y] = this.#stood(flight)
    return [x, this.#lane + y]
  }

  /**
   * Where a day of the cycle stands along the rule, counting from its start.
   */
  x(day: number): number {
    const { craft, inset, playhead } = this.#spec
    const edge                       = schemas.PLAYHEADS[playhead].craft ? craft.inset : inset
    return edge + day / this.#network.length * (this.width - 2 * edge)
  }

  #bursts(cycle: Cycle): string[] {
    const { days, from, grow } = this.#spec.burst
    return this.#network.flights.flatMap(flight => {
      const share = (cycle.time - flight.day) / days
      if (cycle.opening || share < 0 || share >= 1) return []
      return [svg.circle(this.#stood(flight), from + grow * easeOut(share), {
        'class'          : 'tm-cycle-burst',
        'stroke-opacity' : svg.fixed(1 - share, 3)
      })]
    })
  }

  /**
   * The playhead at the cycle's day, as `playhead` draws it: the bar across
   * the rule, the craft over the ruler above its nadir line dotted down to the
   * bar, the craft over the ruler above its two half swaths opening onto the
   * rule, or the craft drawn small on the rule with the days it has just flown
   * lit behind it.
   */
  #head(cycle: Cycle): string[] {
    const { craft, cursor: [top, bottom], playhead, rule } = this.#spec
    const x     = this.x(cycle.time)
    const high  = -craft.lane / 2
    const bar   = svg.el('path', { class: 'tm-cycle-cursor', d: svg.plumb(x, top, bottom) })
    switch (playhead) {
      case 'bar':
        return [bar]
      case 'nadir': {
        const nadir = svg.el('path', { class: 'tm-cycle-nadir', d: svg.plumb(x, high, top) })
        return [nadir, bar, satellite([x, high], craft.scale)]
      }
      case 'swaths':
        return [satellite([x, high], craft.scale, { down: rule - high, spec: craft.beam })]
      case 'trail':
        return [...this.#trail(cycle.time), satellite([x, rule - craft.ride], craft.small)]
    }
  }

  /**
   * How high the lane the craft flies in over the ruler's marks stands, or
   * none where the playhead flies no craft over them.
   */
  get #lane(): number {
    const { craft, playhead } = this.#spec
    return schemas.PLAYHEADS[playhead].aloft ? craft.lane : 0
  }

  /**
   * How lit a pass's pin stands, from set back at 0 to lit fully at 1: lit
   * where it covers the place a reader points at and set back where it does
   * not, set back before its pass flies and lit as it flies, fading to a
   * steady light after, or at one level while nothing moves.
   */
  #lit(flight: Flight, { cycle, pointed }: Moment): number {
    const { fades, flown, rest, waiting } = this.#spec.lit
    if (pointed) return flight.covers.includes(pointed.station) ? 1 : waiting
    if (!cycle) return rest
    const age = cycle.time - flight.day
    return age < 0 ? waiting : flown + (1 - flown) * Math.exp(-age * fades)
  }

  /**
   * Each pass's pin on its stem, its number beside it set further out where it
   * stands close to the last pin on its side and that pin's number stands
   * near, so the two numbers stay apart.
   */
  #pins(lit: (flight: Flight) => number): string[] {
    const { close, named, north, pin, rule, south } = this.#spec
    const last = { north: { at: -Infinity, far: false }, south: { at: -Infinity, far: false } }
    return this.#network.flights.map(flight => {
      const [at, y] = this.#stood(flight)
      const side    = last[flight.way]
      const far     = at - side.at < close && !side.far
      const out     = far ? named.far : named.near
      const shown   = lit(flight)
      const [from, to] = flight.north ? [north + pin.radius, rule] : [rule, south - pin.radius]
      Object.assign(side, { at, far })
      return svg.el('g', { 'data-pass': flight.number }, [
        svg.el('path', {
          class   : 'tm-cycle-stem',
          d       : svg.plumb(at, from, to),
          opacity : svg.fixed(0.35 + 0.65 * shown, 3)
        }),
        svg.circle([at, y], pin.radius + pin.grow * shown, {
          'class'        : 'tm-cycle-pin',
          'fill-opacity' : svg.fixed(shown, 3)
        }),
        svg.words(String(flight.number), {
          'class'       : 'tm-cycle-number',
          'opacity'     : svg.fixed(0.5 + 0.5 * shown, 3),
          'text-anchor' : 'middle',
          'x'           : svg.fmt(at),
          'y'           : svg.fmt(flight.north ? north - out : south + out + named.cap)
        })
      ])
    })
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
      const mark = svg.el('path', { class: 'tm-cycle-notch', d: svg.plumb(at, rule - half, rule + half) })
      if (!tall) return mark
      const [anchor, shift] = day === 0 ? ['start', -nudge] : day === days ? ['end', nudge] : ['middle', 0]
      return mark + svg.words(`Day ${Math.min(day + 1, days)}`, {
        'class'       : 'tm-cycle-day',
        'text-anchor' : anchor,
        'x'           : svg.fmt(at + shift),
        'y'           : dated
      })
    })
    const whole = svg.el('path', { class: 'tm-cycle-axis', d: svg.level(rule, this.x(0), this.x(length)) })
    return [whole, ...ticks].join('')
  }

  /**
   * Where a pass's pin stands among the ruler's marks, beneath any lane.
   */
  #stood(flight: Flight): svg.Point {
    return [this.x(flight.day), flight.north ? this.#spec.north : this.#spec.south]
  }

  /**
   * The days the craft has flown in the last of its trail up to `day`, lit
   * along the rule in steps, each wider and brighter the nearer it stands to
   * the craft.
   */
  #trail(day: number): string[] {
    const { craft: { steps, trail, wake }, rule } = this.#spec
    const from                                    = Math.max(0, day - trail)
    const step                                    = (day - from) / steps
    return Array.from({ length: steps }, (_, index) => {
      const near = smoothstep((index + 1) / steps)
      return svg.el('path', {
        'class'        : 'tm-cycle-trail',
        'd'            : svg.level(rule, this.x(from + index * step), this.x(from + (index + 1) * step)),
        'opacity'      : svg.fixed(near, 3),
        'stroke-width' : svg.fixed(wake * near, 2)
      })
    })
  }
}
