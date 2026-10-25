import { joined, toneOf }    from './route.ts'
import { LANES, type Lanes } from './schemas.ts'
import type { Seat }         from './seat.ts'
import * as svg              from '../../drawing/svg.ts'

/**
 * How a link leaves its seat and enters the next. `out` and `into` shift an
 * end along the side of its box, and `bottom` and `top` take it to the middle
 * of that edge instead, where a link between two seats in one lane leaves and
 * enters by those edges already. `via` runs the link down the gutter standing
 * at that distance across, and `yes` is the answer that sends a question down
 * it.
 */
export interface Ports {
  into? : number | 'top'
  out?  : number | 'bottom'
  via?  : number
  yes?  : boolean
}

/**
 * A link from one seat to the next, drawn from the side of the one box to the
 * side of the other, or down a gutter between the lanes.
 */
export class Link {
  readonly from   : Seat
  readonly key    : string
  readonly to     : Seat
  readonly #lanes : Lanes
  readonly #ports : Ports

  constructor(from: Seat, to: Seat, ports: Ports = {}, lanes: Lanes = LANES) {
    this.from   = from
    this.key    = joined(from.key, to.key)
    this.to     = to
    this.#lanes = lanes
    this.#ports = ports
  }

  /**
   * The link's line, straight down a lane, curving from one box's side to the
   * next, or turning each corner of a gutter by the lanes' bend.
   */
  get d(): string {
    const { into, out, via } = this.#ports
    const [start, end]       = this.ends
    const [x1, y1]           = start
    const [x2, y2]           = end
    const across             = (x1 + x2) / 2
    const down               = (y1 + y2) / 2
    if (via !== undefined) return svg.eased([start, [via, y1], [via, y2], end], this.#lanes.bend)
    if (Math.abs(x1 - x2) < 1) return svg.trail([start, end])
    const bends: svg.Point[] = out === 'bottom'
      ? [[x1, down], [x2, down]]
      : into === 'top' ? [[x2, y1], [x2, y1]] : [[across, y1], [across, y2]]
    return `M${svg.xy(start)} C${[...bends, end].map(svg.xy).join(' ')}`
  }

  /**
   * Where the link leaves its seat and where it enters the next, on the side
   * facing the other box or the gutter it runs down, and by the bottom and the
   * top edges between two seats in one lane.
   */
  get ends(): readonly [svg.Point, svg.Point] {
    const { into = 0, out = 0, via } = this.#ports
    const plumb                      = Math.abs(this.from.x - this.to.x) < 1 && via === undefined
    return [
      out === 'bottom' || plumb ? this.from.bottom : this.from.side(via ?? this.to.x, out),
      into === 'top' || plumb ? this.to.top : this.to.side(via ?? this.from.x, into)
    ]
  }

  /**
   * The line a lit link's color runs along, from its start toward its gutter
   * where it has one and toward its end where it has not, so the answer's
   * color takes over by the first turn.
   */
  get lead(): readonly [svg.Point, svg.Point] {
    const [start, end] = this.ends
    const { via }      = this.#ports
    return [start, via === undefined ? end : [via, start[1]]]
  }

  get tone(): 'no' | 'plain' | 'yes' {
    return toneOf(this.#ports.yes)
  }

  /**
   * The answer that sends a question down this link, or nothing where no
   * question does.
   */
  get yes(): boolean | undefined {
    return this.#ports.yes
  }
}
