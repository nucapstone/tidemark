import { BEAM, type Swath } from '../../drawing/schemas.ts'

/**
 * The card beside the plate, whose strip draws a pass's places `strip` wide
 * in cells `cell` high, an anchor's cell under a dot of radius `anchor`, and
 * whose ticks draw every ring of the cycle `ticks` wide, gathered by pass with
 * `gap` between passes. A ring's tick stands lit fully as it lands, settles
 * over a day to `settled` of that, and stands at `settled` while nothing
 * moves. The card says a pass is settling for `settling` days after it flies.
 */
export interface Card {
  anchor   : number
  cell     : number
  gap      : number
  settled  : number
  settling : number
  strip    : number
  ticks    : number
}

/**
 * How the cycle's clock runs, `speed` days of the cycle a second, and `hurry`
 * times as fast wherever no pass flies within `quiet` days of it.
 */
interface Clock {
  hurry : number
  quiet : number
  speed : number
}

/**
 * The craft that flies along the ruler in place of its bar, the satellite the
 * site's scenes draw, at `scale` of their size, the rule's days running `inset`
 * in from each end so the craft stays inside the ruler at either end. Flying
 * over the ruler, it holds a lane `lane` high above the ruler's marks, its two
 * half swaths opening onto the rule as the scenes' `beam` scaled with it where
 * it draws them. On the rule, the craft is drawn `small` with its middle `ride`
 * above the rule, the days it has flown in the last `trail` lit behind it in
 * `steps` steps, up to `wake` wide at the craft.
 */
interface Craft {
  beam  : Swath
  inset : number
  lane  : number
  ride  : number
  scale : number
  small : number
  steps : number
  trail : number
  wake  : number
}

/**
 * How each pass's lines fan from its pin on the ruler to the gauges it covers.
 * A pass's rings land one after another over `spread` days, and each line sets
 * off `lead` days before its ring lands, eases out of the pin and into the
 * gauge, and fades over `fade` days once the ring has landed. A line is drawn
 * `width` pixels wide at `opacity`, bending through a point `bend` of the way
 * from the gauge's height to the pin's.
 */
interface Fan {
  bend    : number
  fade    : number
  lead    : number
  opacity : number
  spread  : number
  width   : number
}

/**
 * How the plate fits the gauges, `width` by `height` with `pad` clear on each
 * side, its coast drawn on `reach` past each side and `tall` past its top and
 * bottom, a point nearer than `thin` to the last one kept left out.
 */
export interface Fitting {
  height : number
  pad    : number
  reach  : number
  tall   : number
  thin   : number
  width  : number
}

/**
 * What a playhead draws beyond its mark of the day: whether it flies the
 * craft, whether that craft flies over the ruler in a lane above its marks,
 * and whether it lights each pass's half swaths on the plate.
 */
interface Heading {
  aloft  : boolean
  craft  : boolean
  lights : boolean
}

/**
 * The marks on the plate, in pixels on the screen. A gauge stands as a dot of
 * radius `dot`, never under `least` of it, its stroke `stroke` of its radius,
 * and a gauge no pass covers stands in a dashed halo of radius `gap`. Its ring
 * for its first pass stands `ring` out and each further ring `step` beyond the
 * last. Every mark shrinks on a plate narrower than `wide` pixels, down to
 * `small` of its size. A gauge the reader is not pointing at takes `dim` of its
 * ink, and the count beside a gauge rises for `tally` days in type `type` high.
 */
export interface Marks {
  dim    : number
  dot    : number
  gap    : number
  least  : number
  ring   : number
  small  : number
  step   : number
  stroke : number
  tally  : number
  type   : number
  wide   : number
}

export type Playhead = keyof typeof PLAYHEADS

/**
 * How each ring settles on its gauge. It drifts in from `drift` radii beyond
 * its own over `arrive` days, wavering by `waver` of its radius as it lands,
 * and takes its full ink `ink` times as fast as it lands. The cycle's last
 * `leave` days carry every ring out by `carry` radii beyond its own as it
 * fades.
 */
interface Rings {
  arrive : number
  carry  : number
  drift  : number
  ink    : number
  leave  : number
  waver  : number
}

/**
 * The cycle's ruler beneath the plate, drawn `height` high and never narrower
 * than `least`, its days run between `inset` from each end along a rule
 * `rule` down, a tick on each day reaching `tick.short` either side of it and
 * one on each week `tick.tall`, with the week's day named `dated` down, the
 * first and the last named `nudge` past their ticks. A pass flying north
 * stands on a pin `north` down, one flying south `south` down, a pin
 * `pin.radius` across growing by `pin.grow` as it lights, its number
 * `named.near` from it, or `named.far` where it stands within `close` of the
 * last pin on its side and that pin's number stands near, and a number below
 * its pin a further `named.cap` down, so its letters rather than its baseline
 * keep that distance. A pin stands lit at `lit.rest` while nothing moves, at
 * `lit.waiting` before its pass flies, and at `lit.flown` once it has, plus
 * the rest of the way to fully lit fading by `lit.fades` a day after it flies.
 * The day the cycle has reached is marked by its `playhead`, the bar of which
 * runs from `cursor[0]` to `cursor[1]` down, and the `craft` of which flies
 * along the rule. As a pass flies, a ring bursts from its pin over
 * `burst.days` days, from `burst.from` across to `burst.from + burst.grow`.
 */
export interface Ruling {
  burst    : { days: number, from: number, grow: number }
  close    : number
  craft    : Craft
  cursor   : readonly [number, number]
  dated    : number
  height   : number
  inset    : number
  least    : number
  lit      : { fades: number, flown: number, rest: number, waiting: number }
  named    : { cap: number, far: number, near: number }
  north    : number
  nudge    : number
  pin      : { grow: number, radius: number }
  playhead : Playhead
  rule     : number
  south    : number
  tick     : { short: number, tall: number }
}

/**
 * The numbers that tune the network's cycle on the front page, under each part
 * of it.
 */
export interface Settling {
  card  : Card
  clock : Clock
  fan   : Fan
  marks : Marks
  plate : Fitting
  rings : Rings
  ruler : Ruling
}

/**
 * How the ruler can mark the day the cycle has reached. The `bar` draws a bar
 * across the rule, `nadir` flies the craft over the ruler above its nadir line
 * dropping to the bar, `swaths` flies it there above its two half swaths,
 * which open onto the rule beneath it and light on the plate, and `trail`
 * draws it small on the rule with the days it has just flown lit behind it.
 */
export const PLAYHEADS = {
  bar    : { aloft: false, craft: false, lights: false },
  nadir  : { aloft: true,  craft: true,  lights: false },
  swaths : { aloft: true,  craft: true,  lights: true  },
  trail  : { aloft: false, craft: true,  lights: false }
} as const satisfies Readonly<Record<string, Heading>>
export const SETTLING: Settling = {
  card  : { anchor: 1.8, cell: 12, gap: 7, settled: 0.6, settling: 2.4, strip: 300, ticks: 300 },
  clock : { hurry: 3.2, quiet: 1.8, speed: 1.6 },
  fan   : { bend: 0.35, fade: 0.45, lead: 0.55, opacity: 0.44, spread: 1.4, width: 0.6 },
  plate : { height: 400, pad: 26, reach: 60, tall: 340, thin: 0.9, width: 640 },
  rings : { arrive: 1.4, carry: 1.3, drift: 2.4, ink: 1.8, leave: 1.1, waver: 0.06 },

  marks: {
    dim    : 0.22,
    dot    : 3.4,
    gap    : 8,
    least  : 0.8,
    ring   : 7,
    small  : 0.62,
    step   : 3.6,
    stroke : 0.42,
    tally  : 1.8,
    type   : 10,
    wide   : 560
  },

  ruler: {
    burst    : { days: 1.2, from: 5, grow: 13 },
    close    : 28,
    cursor   : [20, 72],
    dated    : 104,
    height   : 106,
    inset    : 18,
    least    : 260,
    lit      : { fades: 1.2, flown: 0.55, rest: 0.7, waiting: 0.06 },
    named    : { cap: 7, far: 21, near: 11 },
    north    : 26,
    nudge    : 4,
    pin      : { grow: 1.8, radius: 3.6 },
    playhead : 'bar',
    rule     : 46,
    south    : 66,
    tick     : { short: 2.5, tall: 5 },
    craft    : {
      beam  : BEAM,
      inset : 32,
      lane  : 40,
      ride  : 6,
      scale : 0.45,
      small : 0.38,
      steps : 16,
      trail : 5,
      wake  : 4
    }
  }
}

/**
 * The settings `spec` sets, with the ruler marking the cycle's day by
 * `playhead`.
 */
export const headed = (playhead: Playhead, spec: Settling = SETTLING): Settling =>
  ({ ...spec, ruler: { ...spec.ruler, playhead } })
