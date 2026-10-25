import { LANES, type Lanes }    from './schemas.ts'
import { STEPS, type StepName } from './steps.ts'
import * as svg                 from '../../drawing/svg.ts'

/**
 * One answer down the right end of a question's box, as the half of the cap
 * it fills and where its word stands, in the box's own frame.
 */
export interface Cap {
  d    : string
  word : 'NO' | 'YES'
  x    : number
  y    : number
  yes  : boolean
}

/**
 * Points about two units apart along a stretch `length` long, from its start
 * up to its end, at the place `at` gives each share of the way along it.
 */
function walk(length: number, at: (share: number) => svg.Point): svg.Point[] {
  const count = Math.max(1, Math.ceil(length / 2))
  return length > 0 ? Array.from({ length: count }, (_, index) => at(index / count)) : []
}

/**
 * One place a step stands on the plate, as its box around the middle of its
 * lane on its row, with a question's answers down its right end.
 */
export class Seat {
  readonly key    : string
  readonly row    : number
  readonly step   : StepName
  readonly #lanes : Lanes

  constructor(key: string, row: number, step: StepName, lanes: Lanes = LANES) {
    this.key    = key
    this.row    = row
    this.step   = step
    this.#lanes = lanes
  }

  get asks(): boolean {
    return STEPS[this.step].kind === 'ask'
  }

  get bottom(): svg.Point {
    return [this.x, this.y + this.#lanes.box.tall]
  }

  /**
   * A question's two answers, yes over no, filling the cap at its right end,
   * each half ending on the box's round end.
   */
  get caps(): readonly Cap[] {
    const { ask: { cap, no, word, yes }, box: { tall } } = this.#lanes
    const left                                          = this.half - cap
    const turn                                          = `A${tall} ${tall} 0 0 1`
    return [
      {
        d    : `M${left} ${-tall}H${this.half - tall}${turn} ${this.half} 0H${left}Z`,
        word : 'YES',
        x    : left + word,
        y    : yes,
        yes  : true
      },
      {
        d    : `M${left} 0H${this.half}${turn} ${this.half - tall} ${tall}H${left}Z`,
        word : 'NO',
        x    : left + word,
        y    : no,
        yes  : false
      }
    ]
  }

  /**
   * How far the box stands either side of its lane's middle.
   */
  get half(): number {
    return this.asks ? this.#lanes.ask.half : this.#lanes.box.half
  }

  /**
   * Where the icon at the head of the box stands, and the scale it is drawn at.
   */
  get icon(): string {
    const { ask, box } = this.#lanes
    return this.asks ? `translate(${-ask.icon} 0)` : `translate(${-box.icon} 0) scale(${box.scale})`
  }

  /**
   * The lines between a question's words and its answers, and between its two
   * answers.
   */
  get parting(): string {
    const left = this.half - this.#lanes.ask.cap
    const tall = this.#lanes.box.tall
    return `M${left} ${-tall}V${tall}M${left} 0H${this.half}`
  }

  /**
   * How round the box's corners run, which makes a question a pill.
   */
  get round(): number {
    return this.asks ? this.#lanes.box.tall : this.#lanes.box.round
  }

  get top(): svg.Point {
    return [this.x, this.y - this.#lanes.box.tall]
  }

  /**
   * Where the box's first line of words starts, in its own frame, higher
   * where a second line sits beneath it.
   */
  get words(): svg.Point {
    const { ask, box, words } = this.#lanes
    return [this.asks ? -ask.words : -box.words, STEPS[this.step].lines.length > 1 ? words.two : words.one]
  }

  get x(): number {
    return this.#lanes.across[STEPS[this.step].where]
  }

  get y(): number {
    return this.#lanes.rows.first + this.row * this.#lanes.rows.pitch
  }

  /**
   * The way round the box clockwise from where the route enters it to where
   * it leaves, once all the way round where the two meet, as the line the dot
   * takes and lights.
   *
   * Args:
   *   into : Where the route enters the box.
   *   out  : Where the route leaves it.
   */
  orbit(into: svg.Point, out: svg.Point): string {
    const ring    = this.#outline()
    const nearest = (point: svg.Point): number => ring.reduce((best, each, index) =>
      svg.distance(each, point) < svg.distance(ring[best]!, point) ? index : best, 0)
    const from  = nearest(into)
    const turned = (nearest(out) - from + ring.length) % ring.length
    const count  = turned > 0 ? turned : ring.length
    const round = Array.from({ length: count - 1 }, (_, step) => ring[(from + step + 1) % ring.length]!)
    return svg.trail([into, ...round, out])
  }

  /**
   * The point on the side of the box facing `toward`, shifted `shift` down
   * from its row's line.
   */
  side(toward: number, shift: number): svg.Point {
    return [this.x + (toward > this.x ? this.half : -this.half), this.y + shift]
  }

  /**
   * The box's outline as points about two units apart, clockwise from the
   * middle of its top edge.
   */
  #outline(): svg.Point[] {
    const { half, round, x, y } = this
    const tall                  = this.#lanes.box.tall
    const run                   = half - round
    const quarter               = Math.PI * round / 2
    const side                  = 2 * (tall - round)
    const turn = (middle: svg.Point, from: number) => (share: number): svg.Point =>
      svg.polar(middle, round, from + share * 90)
    return [
      ...walk(run, share => [x + share * run, y - tall]),
      ...walk(quarter, turn([x + run, y - tall + round], -90)),
      ...walk(side, share => [x + half, y - tall + round + share * side]),
      ...walk(quarter, turn([x + run, y + tall - round], 0)),
      ...walk(2 * run, share => [x + run - share * 2 * run, y + tall]),
      ...walk(quarter, turn([x - run, y + tall - round], 90)),
      ...walk(side, share => [x - half, y + tall - round - share * side]),
      ...walk(quarter, turn([x - run, y - tall + round], 180)),
      ...walk(run, share => [x - run + share * run, y - tall])
    ]
  }
}
