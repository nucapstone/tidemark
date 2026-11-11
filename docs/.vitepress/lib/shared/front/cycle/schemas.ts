import { Aloft } from '../aloft/aloft.ts'

/**
 * The card beside the plate. Its strip draws a pass's places along one line
 * `strip` high, each a dot of radius `dot` scaled from `glow.least` to `glow.most` as its ring
 * lights it, under a stretch of light inked from `reach.least` to `reach.most`
 * the fresher its rings stand. Its ticks draw every ring of the cycle as a
 * stem `ticks` high, gathered by pass with `gap` of the card's width between
 * passes, each standing from `stem.least` to `stem.most` of that height and
 * inked from `inked.least` to `inked.most` as its ring lights it. A ring
 * stands lit fully as it lands, settles over a day to `settled` of that, and
 * stands at `settled` while nothing moves. The card says a pass is settling
 * for `settling` days after it flies.
 */
export interface Card {
  dot      : number
  gap      : number
  glow     : Span
  inked    : Span
  reach    : Span
  settled  : number
  settling : number
  stem     : Span
  strip    : number
  ticks    : number
}

/**
 * How the cycle's clock runs, on at most `fps` of the browser's frames a second,
 * `speed` days of the cycle a second, and `hurry` times as fast wherever no pass
 * flies within `quiet` days of it.
 */
interface Clock {
  fps   : number
  hurry : number
  quiet : number
  speed : number
}

/**
 * How each pass's front crosses the plate's own height at one pace, from `lead`
 * days before the pass flies to `spread` days after it, each place's ring
 * landing as the front crosses the place.
 */
export interface Front {
  lead   : number
  spread : number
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
 * The marks on the plate, in pixels on the screen. A gauge stands as a dot of
 * radius `dot`, never under `least` of it, its stroke `stroke` of its radius,
 * and a gauge no pass covers stands in a dashed halo of radius `gap`. Its ring
 * for its first pass stands `ring` out and each further ring `step` beyond the
 * last. Every mark shrinks on a plate narrower than `wide` pixels, down to
 * `small` of its size. A gauge the reader is not pointing at takes `dim` of its
 * ink.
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
  wide   : number
}

/**
 * How the cycle's close takes each ring off its gauge, carrying it out by
 * `carry` radii beyond its own as it fades over `leave` days, the rings leaving
 * one after another over the close's first `stagger` days in the order they
 * landed, so the close runs the cycle's last `leave` and `stagger` days and the
 * last frame of a lap runs on into the first of the next.
 */
interface Rings {
  carry   : number
  leave   : number
  stagger : number
}

/**
 * The cycle's ruler beneath the plate, drawn `height` high above the lane its
 * craft flies in and never narrower than `least`, its days run along a rule
 * `rule` down, as far in from each end as the `playhead` that flies over them
 * keeps its craft, a tick on each day reaching `tick.short` either side of it
 * and one on each week `tick.tall`, with the week's day named `dated` down, the
 * first and the last named `nudge` past their ticks. A pass flying north stands
 * on a pin `north` down, one flying south `south` down, a pin `pin.radius`
 * across growing by `pin.grow` as it lights, its number `named.near` from it,
 * or `named.far` where it stands within `close` of the last pin on its side and
 * that pin's number stands near, and a number below its pin a further
 * `named.cap` down, so its letters rather than its baseline keep that distance.
 * A pin stands lit at `lit.rest` while nothing moves, at `lit.waiting` before
 * its pass flies, lighting fully over the `lit.rise` days before it does or
 * staying there until it flies where `lit.rise` is zero, and at `lit.flown`
 * once it has, plus the rest of the way to fully lit fading by
 * `lit.fades` a day after it flies, until the cycle's close sets it back to
 * `lit.waiting` as it carries off the rings. As a pass flies, a ring bursts
 * from its pin over `burst.days` days, from `burst.from` across to `burst.from
 * + burst.grow`, inking in over its first sixth.
 */
export interface Ruling {
  burst     : { days: number, from: number, grow: number }
  close     : number
  dated     : number
  height    : number
  least     : number
  lit       : { fades: number, flown: number, rest: number, rise: number, waiting: number }
  named     : { cap: number, far: number, near: number }
  north     : number
  nudge     : number
  pin       : { grow: number, radius: number }
  playhead  : Aloft
  rule      : number
  south     : number
  tick      : { short: number, tall: number }
}

/**
 * The line a pass runs from its pin to each ring it lands, which goes on to draw
 * that ring. Its head sets off `lead` days before the ring lands, `weight` wide,
 * and arrives slimmed to the ring's own weight, `ringed`, taking the ring's ink
 * over the last of its run from `inking` of the way along. The head then draws
 * the ring over `draw` days, the tail following `trail` days behind it.
 */
export interface Tracing {
  draw   : number
  inking : number
  lead   : number
  ringed : number
  trail  : number
  weight : number
}

/**
 * The card's sky. A flare crosses it for each pass, along a lane `lane.from` of
 * the way across the card plus `lane.span` of the card's width for how far
 * across the plate its track runs. Its glint peaks once, `glint.at` of its way
 * across the card, opening over the `glint.rise` of its crossing before that and
 * closing over the `glint.fall` after it, turning from `glint.turn.from` to
 * `glint.turn.to` degrees as it grows from `glint.least` to full size and shrinks
 * to `glint.spent`. The flare fades in over the first `burn.rise` of its crossing
 * and starts to fade out at `burn.fall` of it at the latest. Its core starts at
 * `core.start` opacity, reaches `core.near` at `core.lead` of the crossing ahead of
 * the glint, `core.peak` at the glint, `core.near` as the glint closes, and
 * `core.end` at the finish. Its thread is as long as `thread.seconds` of its flight,
 * scaling from `thread.from` to `thread.near` of that length at the glint, at
 * `thread.ink.start`, `thread.ink.near`, and `thread.ink.end` opacity. Each of
 * `stars.count` seeded stars lies on a square `stars.tile` pixels a side centered on
 * the card, kept only where it stands `stars.clear` pixels clear of every word. One
 * star in `stars.brightEvery` has radius `stars.bright` at `stars.brightInk` opacity,
 * and the rest have a radius from `stars.radius.least` to `stars.radius.most` at an
 * opacity from `stars.ink.least` to `stars.ink.most`. One in `stars.warmEvery` takes
 * the warm tint and one in `stars.coolEvery` the cool one.
 */
interface Sky {
  burn   : { fall: number, rise: number }
  core   : { end: number, lead: number, near: number, peak: number, start: number }
  glint  : { at: number, fall: number, least: number, rise: number, spent: number, turn: { from: number, to: number } }
  lane   : { from: number, span: number }
  stars  : {
    bright      : number
    brightEvery : number
    brightInk   : number
    clear       : number
    coolEvery   : number
    count       : number
    ink         : Span
    radius      : Span
    seed        : number
    tile        : number
    warmEvery   : number
  }
  thread : { from: number, ink: { end: number, near: number, start: number }, near: number, seconds: number }
}

/**
 * The numbers that tune the network's cycle on the front page, under each part
 * of it.
 */
export interface Settling {
  card  : Card
  clock : Clock
  front : Front
  marks : Marks
  plate : Fitting
  rings : Rings
  ruler : Ruling
  sky   : Sky
  trace : Tracing
}

/**
 * The least and the most a part of the card stands at, from a reading of 0 to
 * one of 1.
 */
interface Span {
  least : number
  most  : number
}

export const SETTLING: Settling = {
  clock : { fps: 30, hurry: 3.2, quiet: 1.8, speed: 1.6 },
  front : { lead: 0.55, spread: 1.4 },
  plate : { height: 400, pad: 26, reach: 60, tall: 340, thin: 0.9, width: 640 },
  rings : { carry: 1.3, leave: 1.1, stagger: 2.2 },
  trace : { draw: 0.7, inking: 0.45, lead: 1.1, ringed: 1.15, trail: 0.28, weight: 2 },

  card: {
    dot      : 4,
    gap      : 0.012,
    glow     : { least: 0.85, most: 1.15 },
    inked    : { least: 0.25, most: 0.8 },
    reach    : { least: 0.35, most: 0.7 },
    settled  : 0.6,
    settling : 2.4,
    stem     : { least: 0.22, most: 1 },
    strip    : 30,
    ticks    : 22
  },

  marks: {
    dim    : 0.22,
    dot    : 3.4,
    gap    : 8,
    least  : 0.8,
    ring   : 7,
    small  : 0.62,
    step   : 3.6,
    stroke : 0.42,
    wide   : 560
  },

  sky: {
    burn   : { fall: 0.9, rise: 0.04 },
    core   : { end: 0.25, lead: 0.1, near: 0.42, peak: 0.85, start: 0.34 },
    glint  : { at: 0.46, fall: 0.16, least: 0.1, rise: 0.13, spent: 0.25, turn: { from: -45, to: 24 } },
    lane   : { from: 0.24, span: 0.52 },
    thread : { from: 0.15, ink: { end: 0.28, near: 0.8, start: 0.4 }, near: 0.6, seconds: 0.24 },

    stars: {
      bright      : 0.95,
      brightEvery : 16,
      brightInk   : 0.62,
      clear       : 4,
      coolEvery   : 3,
      count       : 1260,
      ink         : { least: 0.2, most: 0.48 },
      radius      : { least: 0.45, most: 0.75 },
      seed        : 0.45,
      tile        : 1120,
      warmEvery   : 5
    }
  },

  ruler: {
    burst    : { days: 1.2, from: 5, grow: 13 },
    close    : 20,
    dated    : 108,
    height   : 110,
    least    : 260,
    lit      : { fades: 1.2, flown: 0.55, rest: 0.7, rise: 0.15, waiting: 0.1 },
    named    : { cap: 7, far: 23, near: 11 },
    north    : 26,
    nudge    : 4,
    pin      : { grow: 1.8, radius: 3.6 },
    playhead : new Aloft(),
    rule     : 46,
    south    : 66,
    tick     : { short: 2.5, tall: 5 }
  }
}
