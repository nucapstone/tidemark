import * as svg                from '@tidemark/kit/drawing'
import { easeOut, smoothstep } from '@tidemark/kit/drawing'

import type { Place }                 from '../../schedule/schedule.ts'
import { Cycle, type Ring }           from './cycle.ts'
import type { Layout }                from './layout.ts'
import { dot, gapAt, ringAt, seated } from './marks.ts'
import type { Network }               from './network.ts'
import type { Named }                 from './plate.ts'
import type { Ruler }                 from './ruler.ts'
import { Said }                       from './said.ts'
import * as schemas                   from './schemas.ts'

/**
 * What the widget shows: the place a reader points at, and whether the
 * keyboard's focus rather than a pointer holds it, the cycle running, or,
 * where it holds neither, every ring settled while nothing moves.
 */
export interface Moment {
  cycle?   : Cycle
  focused? : boolean
  pointed? : Place
}

/**
 * What a playhead reads to draw the passes' half swaths at one moment: the
 * cycle, the layout the widget or the reel measures, the network, and the
 * settings that tune the cycle.
 */
export interface Lighting {
  cycle   : Cycle
  layout  : Layout
  network : Network
  spec    : schemas.Settling
}

/**
 * The point `share` of the way from `from` to `to`.
 */
export const between = ([fromX, fromY]: svg.Point, [toX, toY]: svg.Point, share: number): svg.Point =>
  [svg.lerp(fromX, toX, share), svg.lerp(fromY, toY, share)]

/**
 * One frame of the network's cycle, laid out as `layout` measures the widget,
 * with every mark it draws over the plate, the half swaths the ruler's playhead
 * draws there, the lines over the whole widget, the ruler's marks, and what the
 * card says. A place a reader points at keeps its ink while every other takes
 * `dim` of it, and a place the keyboard's focus holds also stands on the gauge
 * map's seat.
 */
export class Frame {
  readonly layout  : Layout
  readonly network : Network

  readonly #cycle   : Cycle
  readonly #held    : Place | undefined
  readonly #pointed : Place | undefined
  readonly #running : Cycle | undefined
  readonly #spec    : schemas.Settling

  constructor(
    network                     : Network,
    layout                      : Layout,
    { cycle, focused, pointed } : Moment           = {},
    spec                        : schemas.Settling = schemas.SETTLING
  ) {
    this.layout   = layout
    this.network  = network
    this.#held    = focused ? pointed : undefined
    this.#pointed = pointed
    this.#running = pointed ? undefined : cycle
    this.#cycle   = this.#running ?? new Cycle(network, 0, 0, spec)
    this.#spec    = spec
  }

  /**
   * Every place's dot, the one the keyboard's focus holds on its seat.
   */
  get dots(): string {
    const { places, plate } = this.network
    return places.map(place => {
      const at   = plate.at(place)
      const mark = dot(place.kind, at, this.layout.dot, this.#marked(place), this.#spec.marks)
      return place === this.#held ? seated(at, mark, this.layout.dot) : mark
    }).join('')
  }

  /**
   * The dashed halo around each place no pass covers.
   */
  get gaps(): string {
    const { gapped, plate } = this.network
    return gapped.map(place => gapAt(plate.at(place), this.layout.gap, this.#marked(place))).join('')
  }

  /**
   * Every ring landed, each drifting in from wide as it lands and carried off
   * as the cycle closes.
   */
  get rings(): string {
    return this.#cycle.landed.map(ring => {
      const { lift, opacity } = this.#look(ring)
      if (opacity <= 0.005) return ''
      return ringAt(this.network.plate.at(ring.place), this.layout.ring(ring.order) * lift, {
        ...this.#marked(ring.place),
        'stroke-opacity': svg.fixed(opacity, 3)
      })
    }).join('')
  }

  /**
   * What the card says.
   */
  get said(): Said {
    const { card } = this.#spec
    if (this.#pointed) return Said.pointing(this.network, this.#pointed, card)
    return this.#running ? Said.moving(this.#running, card) : Said.resting(this.network, card)
  }

  /**
   * The count rising beside a place as each ring lands on it, fading as it
   * rises.
   */
  get tallies(): string {
    const cycle = this.#running
    if (!cycle) return ''
    const { tally, type } = this.#spec.marks
    const unit            = this.layout.unit
    return cycle.landed.filter(ring => ring.age <= tally).map(ring => {
      const [x, y] = this.network.plate.at(ring.place)
      const out    = this.layout.ring(ring.place.numbers.length - 1) * 0.75
      const rise   = ring.age / tally
      return svg.words(String(cycle.count(ring.place)), {
        'class'        : 'tm-cycle-tally',
        'data-station' : ring.place.station,
        'font-size'    : svg.fixed(type * unit, 2),
        'opacity'      : svg.fixed(Math.min(1, ring.age * 3) * (1 - smoothstep(rise)), 3),
        'x'            : svg.fmt(x + out + 3 * unit),
        'y'            : svg.fmt(y - out - (2 + 4 * easeOut(rise)) * unit)
      })
    }).join('')
  }

  /**
   * The fan, a pen line from each pass's pin on `ruler` to each place it
   * covers, in the box the fan is drawn over, or none where the ruler's
   * playhead flies the craft, whose take ties each pass to its pin on the
   * plate. Each line sets off before its ring lands, eases out of the pin and
   * into the place, and fades once the ring has landed, on the timing its
   * ring's `line` reads across the loop. A line drawn on partway is the part of
   * its whole curve up to that point, which de Casteljau's construction splits
   * off as a curve of its own.
   */
  fan(ruler: Ruler): string {
    const cycle = this.#running
    if (!cycle || this.#spec.ruler.playhead) return ''
    const { bend, fade, lead, opacity, width } = this.#spec.fan
    return cycle.rings.map(({ line, number, place }) => {
      if (line <= -lead || line >= fade) return ''
      const from    = this.layout.ruled(ruler.pin(this.network.flight(number)))
      const to      = this.layout.placed(this.network.plate.at(place))
      const turn    = [from[0], svg.lerp(to[1], from[1], bend)] as const
      const share   = smoothstep((line + lead) / lead)
      const via     = between(from, turn, share)
      const reached = between(via, between(turn, to, share), share)
      return svg.el('path', {
        'class'        : 'tm-cycle-fan',
        'd'            : `M${svg.xy(from)} Q${svg.xy(via)} ${svg.xy(reached)}`,
        'opacity'      : svg.fixed(opacity * (1 - smoothstep(line / fade)), 3),
        'stroke-width' : width
      })
    }).join('')
  }

  /**
   * The classes a drawing of the plate stands under, as the ruler's playhead
   * paints it, or nothing where it paints nothing of its own.
   */
  get scope(): string {
    return this.#spec.ruler.playhead?.terrain?.scope ?? ''
  }

  /**
   * What the ruler's playhead lays on the plate beneath its light, which stands
   * still from frame to frame, inside the ids `names` gives the plate's drawing,
   * or nothing where it leaves the plate as it stands.
   */
  ground(names: Named): string {
    return this.#spec.ruler.playhead?.terrain?.laid(this.network.plate.part(this.layout.shown), names) ?? ''
  }

  /**
   * The place nearest `at` on the plate, within `reach` pixels of it on the
   * screen, or nothing where no place stands that near.
   */
  reached(at: svg.Point, reach: number): Place | undefined {
    return this.network.nearest(at, reach * this.layout.unit)
  }

  /**
   * The ruler's marks for the moment.
   */
  ruled(ruler: Ruler): string {
    return ruler.marks({ cycle: this.#running, pointed: this.#pointed })
  }

  /**
   * The two half swaths of each pass the craft flies over, as the ruler's
   * playhead draws them on the plate where it flies one, inside the ids
   * `names` gives the plate's drawing.
   */
  swaths(names: Named): string {
    const { playhead } = this.#spec.ruler
    if (!playhead) return ''
    return playhead.swaths({
      cycle   : this.#cycle,
      layout  : this.layout,
      network : this.network,
      spec    : this.#spec
    }, names)
  }

  /**
   * How a ring stands `age` days after it lands: drifting in from wide and
   * wavering as it lands, inking in faster than it drifts, and carried off as
   * the cycle closes.
   */
  #look({ age, landing }: Ring): { lift: number, opacity: number } {
    const spec   = this.#spec.rings
    const landed = Math.min(1, age / spec.arrive)
    const leave  = this.#cycle.leaving(landing)
    const drift  = spec.drift * (1 - easeOut(landed)) + spec.waver * Math.sin(landed * svg.TAU) * (1 - landed)
    return {
      lift    : (1 + drift) * (1 + spec.carry * leave),
      opacity : smoothstep(landed * spec.ink) * (1 - leave)
    }
  }

  /**
   * What each of a place's marks carries, meaning the key of the place it marks
   * and, where a reader points at another place, `dim` of its ink.
   */
  #marked(place: Place): svg.Attributes {
    const dimmed = this.#pointed && this.#pointed !== place
    return { 'data-station': place.station, ...dimmed ? { opacity: svg.fixed(this.#spec.marks.dim, 2) } : {} }
  }
}
