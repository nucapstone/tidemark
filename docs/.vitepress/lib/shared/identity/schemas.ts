import type { PaletteName, RoleName, Side } from '../palette.ts'

/**
 * The contrast curve the palette widget draws for the picked color's ramp
 * steps. The curve stands `height` tall with its plot `inset` from each edge,
 * and it labels the ratios `ticks` up its side, each label standing `gap` off
 * what it names. A point is drawn `point` across and the ramp step picked is
 * ringed at `halo`. The key naming each line runs `key.line` long and sits
 * `key.gap` past the line's last point where `key.room` is left before the
 * plot's edge, and otherwise `key.back` before the point and `key.rise` above
 * or below it.
 */
interface Curve {
  gap    : number
  halo   : number
  height : number
  inset  : { bottom: number, left: number, right: number, top: number }
  key    : { back: number, gap: number, line: number, rise: number, room: number }
  point  : number
  ticks  : readonly number[]
}

/**
 * How far a plot stands in from each edge of its chart.
 */
interface Inset {
  bottom : number
  left   : number
  right  : number
  top    : number
}

/**
 * One chart's own box, `width` by `height` in its own units, with its plot
 * set `inset` in from each edge.
 */
interface Plot {
  height : number
  inset  : Inset
  width  : number
}

/**
 * The palette widget, meaning its contrast curve, the drain its swatch and its
 * knot run, and the ramp step it opens on. A ramp step keeping less than all
 * its chroma glides to its whole mix over the first `drain.at` of
 * `drain.length` milliseconds, then drains to the chroma it keeps, and the
 * widget opens on `start`.
 */
interface Palette {
  curve : Curve
  drain : { at: number, length: number }
  start : PaletteName
}

/**
 * How a reader resizes a mark in the emblems widget. One press of an arrow key
 * moves a mark's size by `steps` for the side that sizes it, and a drag reads
 * the pointer's travel down the page for a height and across it for a width,
 * times `gain` for that side, where the title stands centered on its page and
 * so grows by twice the distance its corner moves.
 */
interface Resizing {
  gain  : Readonly<Record<Side, number>>
  steps : Readonly<Record<Side, number>>
}

/**
 * The Roles widget, meaning the marker it lays on whatever the role a reader
 * points at colors on its mock page, in `marker.hue` at the percentage of it
 * laid behind words, across a surface, into a card, and along a rule, and the
 * seam between the light page and the dark one, which opens `seam.at` percent
 * of the way across and moves `seam.step` at a key.
 */
interface Roles {
  marker : { card: number, hue: RoleName, rule: number, surface: number, words: number }
  seam   : { at: number, step: number }
}

/**
 * How the faces' widget sizes its sample, at the declared type size `size`
 * where the card leaves it room and at `fit` hundredths of the card's width
 * below that, so the widest face still sets the sample on one line.
 */
interface Sample {
  fit  : number
  size : number
}

/**
 * The series widget, meaning the full chart the pen draws every series on and
 * the small chart each series' switch carries, both on the chart ground. Each
 * chart spans `reach` meters either side of zero over `hours` hours, and each
 * example line runs through a point every `step` hours. An example line is
 * the sum of a `lunar` tide and a `solar` one, where the series at place n in
 * the order stands n times `fall` lower and n times `lag` radians later in
 * each tide than the first series. The full chart is ruled at every whole
 * meter it spans, each rule's height written `gutter` left of the plot. The
 * pen draws a whole line on over `draw` milliseconds and lifts one off over
 * `lift`, and a part of a line over that part's share of either, along the
 * cubic in-out `curve`, its nib a dot of radius `nib` riding the line's end.
 * Drawing every line again starts each one `again` milliseconds after the one
 * before it.
 */
interface Series {
  again  : number
  chart  : Plot
  curve  : [number, number, number, number]
  draw   : number
  gutter : number
  hours  : number
  lift   : number
  lunar  : Tide
  nib    : number
  reach  : number
  solar  : Tide
  step   : number
  tile   : Plot
}

/**
 * One tide of an example line, `height` meters high at the first series and
 * turning once every `period` hours.
 */
interface Tide {
  fall   : number
  height : number
  lag    : number
  period : number
}

/**
 * The title widget's guides, in pixels on the page at whatever width the
 * drawing is scaled to. A length's dimension line stands `off` above or
 * beneath the monogram, `beside` the file for a height, or `top` above the
 * file for the file's own lengths, and its end ticks reach `tick` either side
 * of it. An extension line starts `clear` of the monogram and runs `past` the
 * dimension line. A length's figure sits on a chip `gap` clear of the tick,
 * `chip.height` tall with corners rounded to `chip.round` and set at
 * `chip.size`, with `chip.pad` either side of the figure, where each glyph of
 * the mono face spans `chip.glyph` of the size. The drawing keeps `edge` clear
 * around its guides and at least `left` on its left, is never narrower than
 * `least`, and takes `width` until it measures its column.
 */
interface Title {
  beside : number
  chip   : { glyph: number, height: number, pad: number, round: number, size: number }
  clear  : number
  edge   : number
  gap    : number
  least  : number
  left   : number
  off    : number
  past   : number
  tick   : number
  top    : number
  width  : number
}

/**
 * What tunes each widget of the identity page, under the widget's name.
 */
interface Widgets {
  emblems : Resizing
  faces   : Sample
  palette : Palette
  roles   : Roles
  series  : Series
  title   : Title
}

export const WIDGETS: Widgets = {
  emblems : { gain: { height: 1, width: 2 }, steps: { height: 2, width: 20 } },
  faces   : { fit: 4.6, size: 27 },

  palette: {
    drain : { at: 0.34, length: 1450 },
    start : 'toronto-haze',
    curve : {
      gap    : 6,
      halo   : 9.5,
      height : 250,
      inset  : { bottom: 30, left: 40, right: 14, top: 14 },
      key    : { back: 88, gap: 12, line: 14, rise: 15, room: 104 },
      point  : 5,
      ticks  : [1, 3, 7, 21]
    }
  },

  roles: {
    marker : { card: 16, hue: 'celadon-shown', rule: 100, surface: 14, words: 17 },
    seam   : { at: 50, step: 5 }
  },

  series: {
    again  : 160,
    chart  : { height: 250, inset: { bottom: 26, left: 44, right: 10, top: 12 }, width: 600 },
    curve  : [0.65, 0, 0.35, 1],
    draw   : 1400,
    gutter : 8,
    hours  : 36,
    lift   : 1050,
    lunar  : { fall: 0.17, height: 1.55, lag: 0.55, period: 12.42 },
    nib    : 4,
    reach  : 2.2,
    solar  : { fall: 0, height: 0.18, lag: -1, period: 12 },
    step   : 0.25,
    tile   : { height: 110, inset: { bottom: 8, left: 8, right: 8, top: 8 }, width: 200 }
  },

  title: {
    beside : 8,
    chip   : { glyph: 0.6, height: 17, pad: 5, round: 4, size: 11 },
    clear  : 2,
    edge   : 6,
    gap    : 5,
    least  : 160,
    left   : 18,
    off    : 16,
    past   : 4,
    tick   : 5,
    top    : 14,
    width  : 582
  }
}
