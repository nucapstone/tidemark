import { ROLL, type Roll } from './schemas.ts'
import * as svg            from '../../drawing/svg.ts'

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
 * The two trios a reader brings out from behind the badge, the authors on its
 * left and the partners on its right.
 */
export const SIDES  = ['authors', 'partners'] as const
/**
 * The section's three states, the badge alone and each trio out.
 */
export const STATES = ['rest', ...SIDES] as const

/**
 * The point `share` of the way from `from` to `to`.
 */
const between = (from: svg.Point, to: svg.Point, share: number): svg.Point =>
  [svg.lerp(from[0], to[0], share), svg.lerp(from[1], to[1], share)]

/**
 * Where a coin of `side` stands in each state, at `to` while its trio is out
 * and at `hidden` otherwise.
 */
const outAt = (side: Side, to: svg.Point, hidden: At): Spot['at'] => ({
  authors  : side === 'authors' ? [...to, 1] : hidden,
  partners : side === 'partners' ? [...to, 1] : hidden,
  rest     : hidden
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
 * Which trio the party at `index` comes out in.
 */
export const sideOf = (index: number): Side => SIDES.find(side => trioOf(side).includes(index))!

/**
 * The index of each party in the trio on `side`, in the order the section
 * names them.
 */
export const trioOf = (side: Side): number[] => [0, 1, 2].map(at => SIDES.indexOf(side) * 3 + at)

/**
 * Where each part of the team section stands in each of its three states, once
 * in a laptop's column and once in a phone's. A part is placed once at its
 * resting place and moved to each other state by a translation measured in its
 * own size, so the section draws at one size, scales with its column, and
 * moves nothing but the parts meant to move.
 *
 * Args:
 *   roll: How the six coins and the badge are laid out.
 */
export class Stage {
  readonly roll: Roll

  constructor(roll: Roll = ROLL) {
    this.roll = roll
  }

  /**
   * The style the badge and each column of names laid over it are placed by
   * while the section stands at `state`, at the middle on a laptop, and on a
   * phone grown above the middle at rest and raised to the top while a trio is
   * out.
   */
  badge(state: State): Record<string, string> {
    const { narrow, wide } = this.roll
    const [rest, raised]   = this.#phone
    const middle: At       = [...this.#middle, 1]
    const top: At          = [...raised, 1]
    const wideAt           = { authors: middle, partners: middle, rest: middle }
    const narrowAt         = { authors: top, partners: top, rest: [...rest, narrow.grown] as const }
    return this.#styled(state, { at: wideAt, size: wide.badge }, { at: narrowAt, size: narrow.badge })
  }

  /**
   * The custom properties the section's box is sized by, its box on a laptop
   * and on a phone in their own units, beside the widest each grows.
   */
  get boxed(): Record<string, number> {
    const { narrow, wide } = this.roll
    return {
      '--tm-team-laptop-box'    : wide.box[0] / wide.box[1],
      '--tm-team-laptop-widest' : wide.box[0],
      '--tm-team-phone-box'     : narrow.box[0] / narrow.box[1],
      '--tm-team-phone-widest'  : narrow.widest
    }
  }

  /**
   * The style the coin of the party at `index` is placed by while the section
   * stands at `state`, waiting behind the badge until its trio comes out,
   * beside how many of its trio come out ahead of it, the nearest the badge
   * first.
   */
  coin(index: number, state: State): Record<string, number | string> {
    const { narrow, wide } = this.roll
    const side             = sideOf(index)
    const laptop           = this.#laptop[index]!
    const phone            = this.#placed[index]!
    const [rest, raised]   = this.#phone
    const hidden           = this.#behind(raised, phone)
    const wideAt           = outAt(side, laptop, this.#behind(this.#middle, laptop))
    const narrowAt         = { ...outAt(side, phone, hidden), rest: this.#behind(rest, phone) }
    return {
      ...this.#styled(state, { at: wideAt, size: wide.coin }, { at: narrowAt, size: narrow.coin }),
      '--tm-team-ahead': this.#ahead(index)
    }
  }

  /**
   * How many coins of its trio come out ahead of the coin of the party at
   * `index`, meaning those standing nearer the badge on a laptop.
   */
  #ahead(index: number): number {
    const laptop = this.#laptop
    const reach  = svg.distance(laptop[index]!, this.#middle)
    return trioOf(sideOf(index)).filter(other => svg.distance(laptop[other]!, this.#middle) < reach).length
  }

  /**
   * Where a coin waits behind the badge at `from`, a share of the way out
   * toward its place `to` at a share of its size.
   */
  #behind(from: svg.Point, to: svg.Point): At {
    const { scale, share } = this.roll.shut
    return [...between(from, to, share), scale]
  }

  /**
   * Where each coin stands out on a laptop about the badge at the middle, the
   * authors two over one at its left and the partners one over two at its
   * right, each row's coins `gap` apart and the nearest `clear` from the
   * badge's edge.
   */
  get #laptop(): svg.Point[] {
    const { badge, clear, coin, gap } = this.roll.wide
    const [x, y]                      = this.#middle
    const pitch                       = coin + gap
    const rise                        = pitch * Math.sqrt(3) / 4
    const near                        = Math.sqrt((badge / 2 + coin / 2 + clear) ** 2 - rise ** 2)
    return [
      [x - near - pitch, y - rise], [x - near, y - rise], [x - near - pitch / 2, y + rise],
      [x + near, y + rise], [x + near + pitch / 2, y - rise], [x + near + pitch, y + rise]
    ]
  }

  /**
   * The middle of the laptop's box, where the badge stands.
   */
  get #middle(): svg.Point {
    const [across, down] = this.roll.wide.box
    return [across / 2, down / 2]
  }

  /**
   * Where the badge stands on a phone, at rest above the middle and raised
   * to its own half and `top` below the box's top while a trio is out.
   */
  get #phone(): readonly [rest: svg.Point, raised: svg.Point] {
    const { badge, box: [across, down], lift, top } = this.roll.narrow
    return [[across / 2, down / 2 - lift], [across / 2, badge / 2 + top]]
  }

  /**
   * Where each coin stands out on a phone beneath the raised badge, the authors
   * two over one and the partners one over two in the same rows, the first
   * row `lead` beneath the badge.
   */
  get #placed(): svg.Point[] {
    const { badge, box: [across], coin, gap, lead } = this.roll.narrow
    const [, raised]                                = this.#phone
    const pitch                                     = coin + gap
    const first                                     = raised[1] + badge / 2 + lead + coin / 2
    const low                                       = first + pitch * Math.sqrt(3) / 2
    const middle                                    = across / 2
    return [
      [middle - pitch / 2, first], [middle + pitch / 2, first], [middle, low],
      [middle - pitch / 2, low], [middle, first], [middle + pitch / 2, low]
    ]
  }

  /**
   * The style a part is placed by while the section stands at `state`, on a
   * laptop as `wide` and on a phone as `narrow` sets it.
   */
  #styled(state: State, wide: Spot, narrow: Spot): Record<string, string> {
    return {
      ...placed(wide, this.roll.wide.box, 'laptop', state),
      ...placed(narrow, this.roll.narrow.box, 'phone', state)
    }
  }
}
