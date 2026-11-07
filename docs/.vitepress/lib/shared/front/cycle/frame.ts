import * as svg from '@tidemark/kit/drawing'

import { opacityOf }                  from '../../drawing/paint.ts'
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
 * What the light reads to draw the passes' half swaths at one moment: the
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
 * One frame of the network's cycle, laid out as `layout` measures the widget,
 * with every mark it draws over the plate, the ground and the half swaths the
 * ruler's playhead lays there, the ruler's marks, and what the card says. A
 * place a reader points at keeps its ink while every other takes `dim` of it,
 * and a place the keyboard's focus holds also stands on the gauge map's seat.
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
   * The mark painting the plate's ground, which a drawing of the plate carries.
   */
  get paint(): string {
    return this.#spec.ruler.playhead.terrain.paint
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
   * What the card says, over each pass's light as the plate lays it while the
   * cycle runs.
   */
  get said(): Said {
    const { card } = this.#spec
    if (this.#pointed) return Said.pointing(this.network, this.#pointed, card)
    return this.#running ? Said.moving(this.#running, this.#lighting, card) : Said.resting(this.network, card)
  }

  /**
   * The plate at this moment as the marks of a drawing holding it, inside the
   * ids `names` gives the drawing, its definitions beside those in `held` and
   * its layers in a group taking `attributes`.
   */
  drawn(names: Named, held: readonly string[], attributes: svg.Attributes = {}): string[] {
    return [
      svg.el('defs', {}, [this.network.plate.defined(names, this.layout.shown), ...held]),
      svg.el('g', { class: this.paint, ...attributes }, this.layers(names))
    ]
  }

  /**
   * What the ruler's playhead lays on the plate beneath its light, which stands
   * still from frame to frame, inside the ids `names` gives the plate's
   * drawing.
   */
  ground(names: Named): string {
    return this.#spec.ruler.playhead.terrain.laid(this.network.plate.extent, names)
  }

  /**
   * What the plate draws at this moment, each layer apart, in the order they
   * stand: the ground, the half swaths, the shore, the halos, the rings, and
   * the dots, inside the ids `names` gives the plate's drawing.
   */
  layers(names: Named): string[] {
    const { plate } = this.network
    return [this.ground(names), this.swaths(names), plate.coast(names), this.gaps, this.rings, this.dots]
  }

  /**
   * Writes the round target over `place`, reaching `reach` units around it, as
   * the attributes a `circle` carries.
   */
  target(place: Place, reach: number): Record<string, string> {
    const [cx, cy] = this.network.plate.written(place)
    return { cx, cy, r: svg.fmt(reach * this.layout.unit) }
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
   * playhead draws them on the plate, inside the ids `names` gives the plate's
   * drawing.
   */
  swaths(names: Named): string {
    return this.#spec.ruler.playhead.light.swaths(this.#lighting, names)
  }

  /**
   * What the light reads to draw the passes' half swaths at this moment.
   */
  get #lighting(): Lighting {
    return { cycle: this.#cycle, layout: this.layout, network: this.network, spec: this.#spec }
  }

  /**
   * How a ring stands `age` days after it lands: drifting in from wide as it
   * lands, inking in faster than it drifts, and carried off as the cycle
   * closes.
   */
  #look({ age, landing }: Ring): { lift: number, opacity: number } {
    const spec   = this.#spec.rings
    const landed = Math.min(1, age / spec.arrive)
    const leave  = this.#cycle.leaving(landing)
    return {
      lift    : (1 + spec.drift * (1 - svg.easeOut(landed))) * (1 + spec.carry * leave),
      opacity : svg.smoothstep(landed * spec.ink) * (1 - leave)
    }
  }

  /**
   * What each of a place's marks carries, meaning the key of the place it marks
   * and, where a reader points at another place, `dim` of its ink.
   */
  #marked(place: Place): svg.Attributes {
    const dimmed = this.#pointed && this.#pointed !== place
    return { 'data-station': place.station, ...dimmed ? { opacity: opacityOf(this.#spec.marks.dim) } : {} }
  }
}
