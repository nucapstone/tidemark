import * as svg                                 from '@tidemark/kit/drawing'
import { cumsum, max, pairs, range, sort, sum } from 'd3-array'

import { LEGS, type Waits } from './moves.ts'
import { ROLL, type Roll }  from './schemas.ts'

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
 * stands at `state`, each name carrying the `column` the layout stands in,
 * meaning its resting box as shares of the section's, its scale, and how far
 * each of the `LEGS` carrying it moves from there across and down, as shares
 * of its own size.
 */
function placed({ at, size }: Spot, [across, down]: Box, column: 'narrow' | 'wide', state: State): Record<string, string> {
  const [x, y]          = at.rest
  const [sx, sy, scale] = at[state]
  return {
    [`--tm-${column}-across`] : svg.percent(size / across),
    [`--tm-${column}-down`]   : svg.percent(size / down),
    [`--tm-${column}-left`]   : svg.percent((x - size / 2) / across),
    [`--tm-${column}-scale`]  : svg.fixed(scale, 3),
    [`--tm-${column}-top`]    : svg.percent((y - size / 2) / down),
    [`--tm-${column}-x`]      : svg.percent((sx - x) / size / LEGS),
    [`--tm-${column}-y`]      : svg.percent((sy - y) / size / LEGS)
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
   * The custom properties the section's box is sized by, the shape of its box
   * on a laptop and on a phone, beside the widest each grows, as a count of
   * pixels.
   */
  get boxed(): Record<string, number> {
    const [across, down] = this.#laptop.box
    const [narrow, deep] = this.#phone.box
    return {
      '--tm-narrow-aspect' : Number(svg.fixed(narrow / deep, 4)),
      '--tm-narrow-widest' : this.#roll.narrow.widest,
      '--tm-wide-aspect'   : Number(svg.fixed(across / down, 4)),
      '--tm-wide-widest'   : across
    }
  }

  /**
   * The style the coin of the party at `index` is placed by while the section
   * stands at `state`, waiting behind the badge, wherever the badge stands,
   * until its side comes out.
   */
  coin(index: number, state: State): Record<string, string> {
    const side = this.sideOf(index)
    return this.#styled(state, 'coin', ({ coins, out, rest }) => {
      const to = coins[index]!
      return outAt(side, to, this.#behind(out, to), this.#behind(rest, to))
    })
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
   * How many pauses the coin of the party at `index` waits before it moves
   * once the section stands at `state` after `from`. A side coming out deals
   * its coins a deal apart, the nearest the badge on a laptop first, and a
   * side folding away takes them back farthest first, half a deal apart,
   * while a side swapping in for the other waits a swap as well, as the other
   * folds away.
   */
  waits(index: number, state: State, from: State): Waits {
    const { coins, rest } = this.#laptop
    const side            = this.sideOf(index)
    const reach           = svg.distance(coins[index]!, rest)
    const ahead           = this.membersOf(side).filter(other => svg.distance(coins[other]!, rest) < reach).length
    const out             = side === state
    return { swap: out && from !== 'rest' ? 1 : 0, deal: out ? ahead : (this.#counts[side] - 1 - ahead) / 2 }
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
   * `state`, in a laptop's wide column and a phone's narrow one, at the size
   * its layout gives `part` and in each state where `at` stands it in that
   * layout.
   */
  #styled(state: State, part: 'badge' | 'coin', at: (laid: Laid) => Spot['at']): Record<string, string> {
    const { narrow, wide } = this.#roll
    return {
      ...placed({ at: at(this.#laptop), size: wide[part] }, this.#laptop.box, 'wide', state),
      ...placed({ at: at(this.#phone), size: narrow[part] }, this.#phone.box, 'narrow', state)
    }
  }
}
