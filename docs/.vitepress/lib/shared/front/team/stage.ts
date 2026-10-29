import * as svg                                 from '@tidemark/kit/drawing'
import { cumsum, max, pairs, range, sort, sum } from 'd3-array'

import { ROLL, type Roll } from './schemas.ts'

/**
 * A part's middle in one state of the section, beside the scale it stands at
 * there.
 */
type At = readonly [x: number, y: number, scale: number]

/**
 * A box in the section's own units, as how far across and how far down it
 * runs.
 */
type Box = readonly [across: number, down: number]

/**
 * How many parties each side of the badge brings out.
 */
export type Counts = Readonly<Record<Side, number>>

/**
 * Where one layout stands the section, as its box, the badge's middle at rest
 * and while a side is out, the share of its size the badge grows to at rest,
 * and each coin's middle once its side is out, in the order the section names
 * the parties.
 */
interface Laid {
  box   : Box
  coins : readonly svg.Point[]
  grown : number
  out   : svg.Point
  rest  : svg.Point
}

export type Side = (typeof SIDES)[number]

/**
 * A square part's size and its place in each state of the section.
 */
interface Spot {
  at   : Readonly<Record<State, At>>
  size : number
}

export type State = (typeof STATES)[number]

/**
 * The two sides a reader brings out from behind the badge, the authors on its
 * left and the partners on its right.
 */
export const SIDES  = ['authors', 'partners'] as const
/**
 * Each side's sign, which stands the two point-symmetric about the badge, the
 * authors at -1 out to its left, setting off above its middle and leading with
 * a full row, and the partners at 1 out to its right, setting off below its
 * middle and ending on a full row.
 */
const SIGNS: Readonly<Record<Side, -1 | 1>> = { authors: -1, partners: 1 }
/**
 * How far apart two rows of coins stand, as a share of their pitch, where each
 * coin stands half a pitch across from its neighbors in the other row.
 */
const STAGGER = Math.sqrt(3) / 2
/**
 * The section's three states, the badge alone and each side out.
 */
export const STATES = ['rest', ...SIDES] as const

/**
 * Where the section stands each part on a laptop, the badge at the middle of
 * the box and each side's coins out along a zigzag about its middle, every
 * coin `gap` from the next and the nearest `clear` from the badge's edge, read
 * row by row from the left. The box grows across to hold the longer side.
 */
function onLaptop(counts: Counts, { badge, box: [across, down], clear, coin, gap }: Roll['wide']): Laid {
  const outs   = SIDES.map(side => zigzag(counts[side], coin + gap, badge / 2 + coin / 2 + clear))
  const wide   = Math.max(across, 2 * max(outs.flat(), ([out]) => out + coin / 2)!)
  const [x, y] = [wide / 2, down / 2]
  const coins  = SIDES.flatMap((side, at) => sort(
    outs[at]!.map(([out, below]): svg.Point => [x + SIGNS[side] * out, y + SIGNS[side] * below]),
    point => point[1],
    point => point[0]
  ))
  return { box: [wide, down], coins, grown: 1, out: [x, y], rest: [x, y] }
}

/**
 * Where the section stands each part on a phone, the badge `lift` above the
 * middle at rest, grown by `grown`, and raised to stand its own half and `top`
 * below the box's top while a side is out, and each side's coins out beneath
 * it in rows of as many as the box holds across, the first `lead` beneath the
 * badge. The box grows down to hold the longer side.
 */
function onPhone(counts: Counts, narrow: Roll['narrow']): Laid {
  const { badge, box: [across, down], coin, gap, grown, lead, lift, top } = narrow
  const pitch  = coin + gap
  const raised = badge / 2 + top
  const first  = raised + badge / 2 + lead + coin / 2
  const most   = Math.floor((across - coin) / pitch) + 1
  const coins  = SIDES.flatMap(side => rowed(counts[side], most, pitch, SIGNS[side])
    .map(([x, below]): svg.Point => [across / 2 + x, first + below]))
  const deep   = Math.max(down, max(coins, ([, y]) => y + coin / 2)!)
  return { box: [across, deep], coins, grown, out: [across / 2, raised], rest: [across / 2, deep / 2 - lift] }
}

/**
 * Where a coin of `side` stands in each state, at `to` while its side is out,
 * at `aside` while the other side is, and at `rest` while neither is.
 */
const outAt = (side: Side, to: svg.Point, aside: At, rest: At): Spot['at'] => ({
  authors  : side === 'authors' ? [...to, 1] : aside,
  partners : side === 'partners' ? [...to, 1] : aside,
  rest     : rest
})

/**
 * The custom properties one spot is placed by inside `box` while the section
 * stands at `state`, each name carrying `layout`, meaning its resting box as
 * shares of the section's, and its translation from there as shares of its
 * own size beside its scale.
 */
function placed(
  { at, size }   : Spot,
  [across, down] : Box,
  layout         : string,
  state          : State
): Record<string, string> {
  const [x, y]          = at.rest
  const [sx, sy, scale] = at[state]
  return {
    [`--tm-team-${layout}-across`] : svg.percent(size / across),
    [`--tm-team-${layout}-down`]   : svg.percent(size / down),
    [`--tm-team-${layout}-left`]   : svg.percent((x - size / 2) / across),
    [`--tm-team-${layout}-scale`]  : svg.fixed(scale, 3),
    [`--tm-team-${layout}-top`]    : svg.percent((y - size / 2) / down),
    [`--tm-team-${layout}-x`]      : svg.percent((sx - x) / size),
    [`--tm-team-${layout}-y`]      : svg.percent((sy - y) / size)
  }
}

/**
 * Where each of `count` coins stands in rows of at most `most`, as how far
 * across from the middle and how far below the first row, each row centered
 * with its coins `pitch` apart. A row stands a pitch beneath the one before,
 * or `STAGGER` of a pitch where the two rows differ in parity and so stand
 * half a pitch across from each other. The short row comes last where `sign`
 * is -1 and first where it is 1.
 */
function rowed(count: number, most: number, pitch: number, sign: -1 | 1): svg.Point[] {
  const full  = range(0, count, most).map(from => Math.min(most, count - from))
  const rows  = sign < 0 ? full : full.toReversed()
  const steps = pairs(rows, (above, below) => (above + below) % 2 ? pitch * STAGGER : pitch)
  const drops = [0, ...cumsum(steps)]
  return rows.flatMap((length, row) => range(length).map((at): svg.Point =>
    [(at - (length - 1) / 2) * pitch, drops[row]!]))
}

/**
 * How far each of `count` coins stands out from the badge's middle on a laptop
 * and how far below it, the nearest first, along a zigzag in two rows about
 * the middle setting off in the lower, each coin `pitch` from the next and the
 * nearest `reach` from the middle, or level with the middle where it stands
 * alone.
 */
function zigzag(count: number, pitch: number, reach: number): svg.Point[] {
  const rise = count > 1 ? pitch * STAGGER / 2 : 0
  const near = Math.sqrt(reach ** 2 - rise ** 2)
  return range(count).map((at): svg.Point => [near + at * pitch / 2, at % 2 ? -rise : rise])
}

/**
 * Where each part of the team section stands in each of its three states, once
 * in a laptop's column and once in a phone's, for as many parties as each side
 * brings out. A part is placed once at its resting place and moved to each
 * other state by a translation measured in its own size, so the section draws
 * at one size, scales with its column, and moves nothing but the parts meant
 * to move.
 *
 * Args:
 *   counts : How many parties each side brings out.
 *   roll   : How the coins and the badge are laid out.
 */
export class Stage {
  readonly #counts : Counts
  readonly #laptop : Laid
  readonly #phone  : Laid
  readonly #roll   : Roll

  constructor(counts: Counts, roll: Roll = ROLL) {
    this.#counts = counts
    this.#roll   = roll
    this.#laptop = onLaptop(counts, roll.wide)
    this.#phone  = onPhone(counts, roll.narrow)
  }

  /**
   * The style the badge and each column of names laid over it are placed by
   * while the section stands at `state`, at the middle on a laptop, and on a
   * phone grown above the middle at rest and raised to the top while a side
   * is out.
   */
  badge(state: State): Record<string, string> {
    return this.#styled(state, 'badge', ({ grown, out, rest }) =>
      ({ authors: [...out, 1], partners: [...out, 1], rest: [...rest, grown] }))
  }

  /**
   * The custom properties the section's box is sized by, its box on a laptop
   * and on a phone in their own units, beside the widest each grows.
   */
  get boxed(): Record<string, number> {
    const [across, down] = this.#laptop.box
    const [narrow, deep] = this.#phone.box
    return {
      '--tm-team-laptop-box'    : across / down,
      '--tm-team-laptop-widest' : across,
      '--tm-team-phone-box'     : narrow / deep,
      '--tm-team-phone-widest'  : this.#roll.narrow.widest
    }
  }

  /**
   * The style the coin of the party at `index` is placed by while the section
   * stands at `state`, waiting behind the badge, wherever the badge stands,
   * until its side comes out, beside how many of its side come out ahead of
   * it, the nearest the badge first, and how many after it.
   */
  coin(index: number, state: State): Record<string, number | string> {
    const side  = this.sideOf(index)
    const ahead = this.#ahead(index)
    return {
      ...this.#styled(state, 'coin', ({ coins, out, rest }) => {
        const to = coins[index]!
        return outAt(side, to, this.#behind(out, to), this.#behind(rest, to))
      }),
      '--tm-team-after' : this.#counts[side] - 1 - ahead,
      '--tm-team-ahead' : ahead
    }
  }

  /**
   * How many parties the longer side brings out.
   */
  get longest(): number {
    return Math.max(...Object.values(this.#counts))
  }

  /**
   * The index of each party on `side`, in the order the section names them.
   */
  membersOf(side: Side): number[] {
    const first = sum(SIDES.slice(0, SIDES.indexOf(side)), one => this.#counts[one])
    return range(first, first + this.#counts[side])
  }

  /**
   * Which side the party at `index` comes out on.
   */
  sideOf(index: number): Side {
    return SIDES.find(side => this.membersOf(side).includes(index))!
  }

  /**
   * How many coins of its side come out ahead of the coin of the party at
   * `index`, meaning those standing nearer the badge on a laptop.
   */
  #ahead(index: number): number {
    const { coins, rest } = this.#laptop
    const reach           = svg.distance(coins[index]!, rest)
    return this.membersOf(this.sideOf(index))
      .filter(other => svg.distance(coins[other]!, rest) < reach).length
  }

  /**
   * Where a coin waits behind the badge at `from`, a share of the way out
   * toward its place `to` at a share of its size.
   */
  #behind(from: svg.Point, to: svg.Point): At {
    const { scale, share } = this.#roll.shut
    return [svg.lerp(from[0], to[0], share), svg.lerp(from[1], to[1], share), scale]
  }

  /**
   * The style the badge or a coin is placed by while the section stands at
   * `state`, on a laptop and on a phone, at the size its layout gives `part`
   * and in each state where `at` stands it in that layout.
   */
  #styled(state: State, part: 'badge' | 'coin', at: (laid: Laid) => Spot['at']): Record<string, string> {
    const { narrow, wide } = this.#roll
    return {
      ...placed({ at: at(this.#laptop), size: wide[part] }, this.#laptop.box, 'laptop', state),
      ...placed({ at: at(this.#phone), size: narrow[part] }, this.#phone.box, 'phone', state)
    }
  }
}
