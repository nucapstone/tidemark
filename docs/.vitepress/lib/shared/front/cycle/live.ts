import * as svg from '@tidemark/kit/drawing'

import { of }                 from '../../drawing/paint.ts'
import type { Shone, Swaths } from '../aloft/swaths.ts'
import type { Flight }        from './flight.ts'
import type { Frame }         from './frame.ts'
import type { Named }         from './plate.ts'
import type { Ruler }         from './ruler.ts'
import type { Stood }         from './stood.ts'
import { Trace }              from './trace.ts'

/**
 * What of the plate's drawing stays the same from frame to frame until a reader
 * points at a place or the page lays the widget out again.
 */
export interface Standing {
  coast   : string
  defined : string
  dots    : string
  gaps    : string
  ground  : string
  light   : string
  sea     : string
}

/**
 * A line running at one moment: the line itself, how far it stands from its
 * ring's landing and through the cycle's close, the mark's key, and the way its
 * pass flies.
 */
export interface Running {
  age   : number
  key   : string
  leave : number
  line  : Trace
  way   : Flight['way']
}

/**
 * One frame as the widget keeps it on the page, where every mark that moves
 * stands from frame to frame as its attributes, and only what stands still is
 * set as one drawing.
 */
export class Live {
  readonly frame: Frame

  constructor(frame: Frame) {
    this.frame = frame
  }

  /**
   * Every ring standing on the plate as the attributes of its mark, a ring still
   * being drawn by its line held back until the line has closed it, each carried
   * off as the cycle closes.
   */
  get rings(): svg.Attributes[] {
    const { network: { plate }, standing } = this.frame
    return standing.map(({ opacity, radius, ring }) => {
      const [cx, cy] = plate.written(ring.place)
      return Object.assign(this.frame.marked(ring.place), {
        'class'          : of('pass-ring'),
        'cx'             : cx,
        'cy'             : cy,
        'key'            : `${ring.number}-${ring.place.station}`,
        'r'              : svg.fixed(radius, 2),
        'stroke-opacity' : svg.fixed(opacity, 3)
      })
    })
  }

  /**
   * The stops of the gradient each pass's light rises along behind its front.
   */
  get risen(): string {
    return this.#light.risen
  }

  /**
   * What the ruler's playhead lays of each lit pass at this moment, as the
   * attributes of the marks that draw it, inside the ids `names` gives the
   * plate's drawing.
   */
  shone(names: Named): Shone[] {
    return this.#light.shone(this.frame.lighting, names)
  }

  /**
   * What of the plate's drawing stands still at this moment, inside the ids
   * `names` gives it.
   */
  standing(names: Named): Standing {
    const { dots, gaps, layout, lighting, network: { plate } } = this.frame
    return {
      coast   : plate.coast(names),
      defined : plate.defined(names, layout.shown),
      dots    : dots,
      gaps    : gaps,
      ground  : this.frame.ground(names),
      light   : this.#light.still(lighting, names),
      sea     : this.#light.sea(names)
    }
  }

  /**
   * The line each pass runs at this moment from its pin on `ruler` to each ring
   * it lands, where the widget's parts stand as `stood` measures them, or nothing
   * where the cycle is not running.
   */
  lines(ruler: Ruler, stood: Stood): Running[] {
    const { layout, network, running, spec: { rings, trace } } = this.frame
    return (running?.running ?? []).flatMap(({ age, leave, ring }) => {
      if (leave >= 0.995) return []
      const flight = network.flight(ring.number)
      const [x, y] = network.plate.written(ring.place).map(Number)
      const radius = stood.scale * Number(svg.fixed(layout.ring(ring.order) * (1 + rings.carry * leave), 2))
      return [{
        age,
        key  : `${ring.number}-${ring.place.station}`,
        leave,
        line : new Trace(stood.ruled(ruler.pin(flight)), stood.plated([x!, y!]), radius, trace),
        way  : flight.way
      }]
    })
  }

  /**
   * The lines running at this moment, as the attributes the widget keeps each by.
   */
  traces(ruler: Ruler, stood: Stood): svg.Attributes[] {
    return this.lines(ruler, stood).map(({ age, key, leave, line, way }) => Object.assign(line.at(age, leave), {
      class : `${of('cycle-trace')} ${of(`cycle-trace-${way}`)}`,
      key
    }))
  }

  /**
   * What lays each pass's light on the plate.
   */
  get #light(): Swaths {
    return this.frame.spec.ruler.playhead.light.marks
  }
}
