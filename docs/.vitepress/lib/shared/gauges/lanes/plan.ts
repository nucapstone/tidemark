import * as svg                                    from '@tidemark/kit/drawing'
import { Link, type Ports }                        from './link.ts'
import type { Route }                              from './route.ts'
import { LANES, type Lanes }                       from './schemas.ts'
import { Seat }                                    from './seat.ts'
import type { Situation }                          from './situation.ts'
import { NAMED, STEPS, type StepName, type Where } from './steps.ts'

/**
 * What a reader holds under the pointer, as a lane's head, a step's box, or
 * one answer of a question.
 */
export type Held = { lane: Where } | { seat: string, yes?: boolean }

/**
 * The seats and links a held mark lights, every other one dimmed.
 */
export interface Lit {
  links : ReadonlySet<string>
  seats : ReadonlySet<string>
}

/**
 * Every link between two seats, as the seat it leaves, the seat it enters,
 * and its ports, from the top of the plate down.
 */
const LINKS: readonly (readonly [string, string, Ports?])[] = [
  ['look',            'saved'],
  ['saved',           'refresh',         { yes: true }],
  ['saved',           'columns-whole',   { into: -8, out: 9, yes: false }],
  ['refresh',         'columns-whole',   { into: 8, out: -9, yes: true }],
  ['refresh',         'small',           { yes: false }],
  ['columns-whole',   'whole',           { via: 652 }],
  ['small',           'months',          { into: -8, out: -9, yes: true }],
  ['small',           'columns-join',    { into: -8, out: 9, yes: false }],
  ['columns-join',    'same-join',       { into: 'top', out: 9 }],
  ['same-join',       'join',            { into: -8, yes: true }],
  ['same-join',       'whole',           { out: 9, via: 652, yes: false }],
  ['join',            'months',          { into: 0, out: 8 }],
  ['months',          'accepted',        { into: 'top', out: 9 }],
  ['accepted',        'differs',         { into: -8, via: 221, yes: true }],
  ['accepted',        'columns-refused', { into: -8, out: 9, yes: false }],
  ['columns-refused', 'same-refused',    { into: 'top', out: 9 }],
  ['same-refused',    'fail',            { yes: true }],
  ['same-refused',    'whole',           { out: 9, via: 652, yes: false }],
  ['differs',         'days',            { into: 0, out: -9, yes: true }],
  ['differs',         'keep',            { out: 8, via: 8, yes: false }],
  ['days',            'readings'],
  ['readings',        'returned',        { into: 'top', out: 9 }],
  ['whole',           'returned',        { into: 'top', out: 'bottom' }],
  ['returned',        'save',            { into: -8, out: 8, yes: true }],
  ['returned',        'earlier',         { yes: false }],
  ['earlier',         'keep',            { out: 8, yes: true }],
  ['earlier',         'save',            { into: 8, out: -8, yes: false }]
]
/**
 * The row each seat stands on and the step it holds, where the step asking
 * which columns the dataset publishes and the step asking whether they are the
 * same as last time each stand at every place the route can reach them.
 */
const SEATS = {
  accepted          : { row: 8,  step: 'accepted' },
  'columns-join'    : { row: 4,  step: 'columns'  },
  'columns-refused' : { row: 9,  step: 'columns'  },
  'columns-whole'   : { row: 2,  step: 'columns'  },
  days              : { row: 13, step: 'days'     },
  differs           : { row: 12, step: 'differs'  },
  earlier           : { row: 17, step: 'earlier'  },
  fail              : { row: 11, step: 'fail'     },
  join              : { row: 6,  step: 'join'     },
  keep              : { row: 18, step: 'keep'     },
  look              : { row: 0,  step: 'look'     },
  months            : { row: 7,  step: 'months'   },
  readings          : { row: 14, step: 'readings' },
  refresh           : { row: 2,  step: 'refresh'  },
  returned          : { row: 16, step: 'returned' },
  'same-join'       : { row: 5,  step: 'same'     },
  'same-refused'    : { row: 10, step: 'same'     },
  save              : { row: 17, step: 'save'     },
  saved             : { row: 1,  step: 'saved'    },
  small             : { row: 3,  step: 'small'    },
  whole             : { row: 15, step: 'whole'    }
} as const satisfies Readonly<Record<string, { row: number, step: StepName }>>

/**
 * Every member of `all` but the ones `taken` names, then those in the order
 * `taken` names them.
 */
function lastOf<T extends { key: string }>(all: ReadonlyMap<string, T>, taken: readonly string[]): T[] {
  return [...all.values()].filter(one => !taken.includes(one.key)).concat(taken.map(key => all.get(key)!))
}

/**
 * Every seat and link of the fetch's lanes, laid out as the lanes' record
 * sets out.
 */
export class Plan {
  readonly lanes : Lanes
  readonly links : ReadonlyMap<string, Link>
  readonly seats : ReadonlyMap<string, Seat>

  constructor(lanes: Lanes = LANES) {
    this.lanes = lanes
    this.seats = new Map(Object.entries(SEATS).map(([key, { row, step }]) =>
      [key, new Seat(key, row, step, lanes)]))
    this.links = new Map(LINKS.map(([from, to, ports]) => {
      const link = new Link(this.seats.get(from)!, this.seats.get(to)!, ports, lanes)
      return [link.key, link]
    }))
  }

  /**
   * How tall the plate stands, from its top to below the last row.
   */
  get height(): number {
    const { first, foot, pitch } = this.lanes.rows
    return first + Math.max(...[...this.seats.values()].map(seat => seat.row)) * pitch + foot
  }

  /**
   * The link a question's answer sends the fetch down.
   */
  answered(seat: string, yes: boolean): Link {
    return [...this.links.values()].find(link => link.from.key === seat && link.yes === yes)!
  }

  /**
   * Where a lane's head sets its icon and its name across from the lane's
   * middle, the two centered together as one, each rounded to a tenth as a
   * drawing is written.
   */
  head(where: Where): { icon: string, name: string } {
    const { heads } = this.lanes
    const left      = -(heads.gap + NAMED[where].length * heads.advance) / 2
    return { icon: svg.fmt(left + heads.icon), name: svg.fmt(left + heads.gap) }
  }

  /**
   * What a held mark lights. A lane's head lights every seat in its lane, and
   * a box lights itself, every link touching it, and the seat at the far end
   * of each. An answer lights the route it leads to from its question on,
   * whether or not it is the answer taken, and where the route never reaches
   * its question, the link it takes and the seat that link enters.
   *
   * Args:
   *   held      : The lane's head, the box, or the answer a reader holds.
   *   situation : What holds for the gauge, whose route an answer follows.
   */
  lit(held: Held, situation: Situation): Lit {
    if ('lane' in held) {
      const seats = [...this.seats.values()].filter(seat => STEPS[seat.step].where === held.lane)
      return { links: new Set(), seats: new Set(seats.map(seat => seat.key)) }
    }
    const { seat, yes } = held
    if (yes === undefined) {
      const touching = [...this.links.values()].filter(link => link.from.key === seat || link.to.key === seat)
      return {
        links : new Set(touching.map(link => link.key)),
        seats : new Set([seat, ...touching.flatMap(link => [link.from.key, link.to.key])])
      }
    }
    const onward = situation.onward(seat, yes)
    if (onward.stops.length > 0) return { links: new Set(onward.links), seats: new Set(onward.seats) }
    const taken = this.answered(seat, yes)
    return { links: new Set([taken.key]), seats: new Set([seat, taken.to.key]) }
  }

  /**
   * Every link the route runs down, then every seat it takes, each after every
   * one it leaves out, which is the order the plate draws them in so no branch
   * the route leaves out crosses over it.
   */
  order(route: Route): { links: Link[], seats: Seat[] } {
    return { links: lastOf(this.links, route.links), seats: lastOf(this.seats, route.seats) }
  }

  /**
   * The way round each box the route takes, keyed by its seat, from where the
   * route enters it to where it leaves, or from the top of the first box and
   * all the way round the last.
   */
  rounds(route: Route): ReadonlyMap<string, string> {
    return new Map(route.seats.map((key, index) => {
      const seat = this.seats.get(key)!
      const into = index > 0 ? this.links.get(route.links[index - 1]!)!.ends[1] : seat.top
      const out  = index < route.links.length ? this.links.get(route.links[index]!)!.ends[0] : into
      return [key, seat.orbit(into, out)]
    }))
  }
}

export const PLAN = new Plan()
