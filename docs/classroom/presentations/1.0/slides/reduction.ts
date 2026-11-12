/**
 * Slide 6, From a Pass to One Height: an interactive version of the heights
 * page's widget, pass 520's samples at Bar Harbor narrowed beat by beat to one
 * height and its uncertainties by the widget's own helpers, each beat one of
 * the widget's settings. The map stands centered and large while the reach
 * ring closes to 5 km, the cells beyond it going out as it passes them, and
 * the cells the coast and surface conditions leave out drop away in a ripple
 * out from the gauge, the count falling with the cells. On the median's beat
 * the map slides to the left as the bins' axis draws across the right, and
 * every usable sample flies into its centimeter's bin, stacking into the
 * distribution of the pass's heights with the median standing through it.
 * On the clipping beat the tails beyond two spreads shade in, each clipped
 * sample falls out of its bin, the outermost first, and the count of kept
 * samples runs down, and the uncertainties land under the bins.
 */
import * as svg       from '@tidemark/kit/drawing'
import { smoothstep } from '@tidemark/kit/drawing'

import { PACE }                from '../../../../.vitepress/lib/shared/heights/pace.ts'
import type { Scene, Slide }   from '../../beats/scene.ts'
import { NARRATED }            from '../talk/pass.ts'
import { opacityTo }           from '../../stage/svg.ts'
import { heading }             from '../../stage/type.ts'
import { readout }             from './readout.ts'
import { type State, states }  from './reductions.ts'

/**
 * The map's middle and radius where it stands at the left, and how much larger
 * it stands centered on the first three beats.
 */
const FACE = { cx: 320, cy: 560, large: 280 / 245, r: 245 } as const
/**
 * The bins' axis, from its left end to its right standing on `base`, sixty
 * centimeters across.
 */
const BINS = { base: 600, x0: 640, x1: 1480 } as const

/**
 * Where a sample `east` and `north` of the gauge stands on the map at the left.
 */
const at = (east: number, north: number): svg.Point =>
  [FACE.cx + east / NARRATED.pass.radius * FACE.r, FACE.cy - north / NARRATED.pass.radius * FACE.r]

/**
 * The bins' axis, drawing across on the median's beat on the map's own ease,
 * its near end held clear of the map's sea as the map slides away, so the two
 * never cross, its centimeters coming in once the map stands at the left, and
 * the median standing through the bins.
 */
function axis(sc: Scene): void {
  const { base, x0, x1 } = BINS
  const line             = sc.el('line', {
    class : 'tk-tick-major tk-six-axis',
    x1    : x0,
    x2    : x0,
    y1    : base + 4,
    y2    : base + 4
  })
  const ticks = sc.g()
  for (const k of [-30, -15, 0, 15, 30]) {
    const words = k ? `${k > 0 ? '+' : '−'}${Math.abs(k)}${Math.abs(k) === 30 ? ' cm' : ''}` : '0'
    sc.text(xOf(k), base + 36, words, 'tk-mono tk-mid text-quiet', {}, ticks)
  }
  let [near, far, shown] = [Number.NaN, Number.NaN, Number.NaN]
  sc.tick(s => {
    const nearNow = Math.round(Math.max(x0, clear(s.p(3, 0.9, 0, smoothstep))) * 10) / 10
    const farNow  = Math.round((x0 + (x1 - x0) * s.p(3, 0.9, 0.2, smoothstep)) * 10) / 10
    if (nearNow !== near || farNow !== far) {
      near               = line.x1.baseVal.value = nearNow
      far                = line.x2.baseVal.value = farNow
      line.style.display = far > near ? '' : 'none'
    }
    const strength = s.p(3, 0.5, 0.9, smoothstep)
    if (strength !== shown) opacityTo(ticks, shown = strength)
  })
  const median = sc.g()
  sc.el('line', { class: 'tk-six-median', x1: xOf(0), x2: xOf(0), y1: 330, y2: base + 4 }, median)
  median.style.transitionDelay = '1200ms'
  sc.at(3, median)
}

/**
 * Each usable sample as a bead in its centimeter's bin, flying from its cell
 * once the map has settled at the left, the ones nearest the median first,
 * and on the clipping beat falling out of its bin in its turn, the farthest
 * from the median first.
 */
function beaded(sc: Scene, reductions: readonly State[]): void {
  const median = reductions[3]!.red.height
  const bins   = new Map<number, number>()
  const beads  = sc.g()
  const placed = [...reductions[3]!.usable].flatMap(sample => {
    const bin = binOf(sample.height, median)
    if (Math.abs(bin) > 30) return []
    const k = bins.get(bin) ?? 0
    bins.set(bin, k + 1)
    const [tx, ty] = [xOf(bin), BINS.base - 6 - k * 4.9]
    const [fx, fy] = at(sample.east, sample.north)
    const flight   = `${Math.round(900 + Math.abs(bin) * 18 + k * 4)}ms`
    const style    = `--fx: ${(fx - tx).toFixed(1)}px; --fy: ${(fy - ty).toFixed(1)}px; --at: ${flight}`
    return [{
      bead   : sc.el('circle', {
        class : 'tk-six-bead',
        cx    : tx.toFixed(1),
        cy    : ty.toFixed(1),
        r     : 2.7,
        style : style
      }, beads),
      flight : flight,
      sample : sample
    }]
  })
  sc.on(beat => {
    for (const { bead, flight, sample } of placed) {
      const out = beat >= 4 && !reductions[beat]!.kept.has(sample)
      bead.classList.toggle('on', beat >= 3)
      const fall = `${Math.round((reductions[4]!.leave.get(sample) ?? 0) * 1000)}ms`
      bead.style.setProperty('--at', out ? fall : flight)
      bead.classList.toggle('tk-six-out', out)
    }
  })
}

/**
 * The centimeter's bin a `height` falls in, counted off the `median`.
 */
const binOf = (height: number, median: number): number => Math.round((height - median) / 0.01)

/**
 * Where the map's sea ends on the right `q` of the way from centered to its
 * place at the left, with a little room past it.
 */
const clear = (q: number): number =>
  svg.lerp(800, FACE.cx, q) + (FACE.r + 14) * svg.lerp(FACE.large, 1, q) + 16

/**
 * The clipping: the tails beyond two spreads shaded and named on the
 * clipping's own ease, with a bound at each.
 */
function clipped(sc: Scene, reductions: readonly State[]): void {
  const keptBins = [...reductions[4]!.kept].map(sample => binOf(sample.height, reductions[3]!.red.height))
  const [lo, hi] = [xOf(Math.min(...keptBins) - 1), xOf(Math.max(...keptBins))]
  const tails    = sc.g()
  for (const [from, to] of [[xOf(-30.5), lo], [hi, xOf(29.5)]] as const) {
    sc.el('rect', {
      class  : 'tk-six-tail',
      height : BINS.base + 4 - 330,
      width  : to - from,
      x      : from,
      y      : 330
    }, tails)
    sc.text((from + to) / 2, 362, 'Clipped', 'tk-label tk-mid text-apricot-text', {}, tails)
  }
  for (const edge of [lo, hi]) sc.el('line', {
    class : 'tk-six-bound',
    x1    : edge,
    x2    : edge,
    y1    : 330,
    y2    : BINS.base + 4
  }, tails)
  let tailed = Number.NaN
  sc.tick(s => {
    const strength = s.p(4, PACE.clip, 0, smoothstep)
    if (strength !== tailed) opacityTo(tails, tailed = strength)
  })
}

/**
 * The pass's map: its sea, each sample's cell, the reach ring, the gauge, and
 * the scale. A step on to the next beat takes each cell away at its own
 * moment, as the ring closes past it or the front from the gauge reaches it,
 * so they go in a ripple and the count follows them, while a step back or a
 * jump changes all at once.
 */
function mapped(sc: Scene, reductions: readonly State[]): SVGGElement {
  const { cx, cy, r } = FACE
  const face          = sc.g()
  sc.el('circle', { class: 'tk-sea', cx, cy, r: r + 14 }, face)
  const cells = NARRATED.samples.map(sample => ({
    cell   : sc.el('path', {
      class : 'tk-six-cell',
      d     : svg.polygon(NARRATED.cell(sample).map(([east, north]) => at(east, north)))
    }, face),
    sample : sample
  }))
  const ring = sc.el('circle', { class: 'tk-six-ring', cx, cy, r }, face)
  sc.el('circle', { class: 'tk-six-gauge', cx, cy, r: 8 }, face)
  sc.text(cx, cy - r - 28, 'N', 'tk-label tk-mid', {}, face)
  sc.el('path', { class: 'tk-six-scale', d: `M${cx - r} ${cy + r + 34}h${r / 5}` }, face)
  sc.text(cx - r + r / 5 + 14, cy + r + 42, '2 km', 'tk-label', {}, face)
  sc.on((beat, instant) => {
    const state    = reductions[beat]!
    const stepping = !instant && beat === sc.beat + 1
    for (const { cell, sample } of cells) {
      const leaves               = stepping ? state.leave.get(sample) : 0
      cell.style.transitionDelay = leaves ? `${Math.round(leaves * 1000)}ms` : ''
      cell.classList.toggle('tk-six-away', !state.within.has(sample))
      cell.classList.toggle('tk-six-cut', state.within.has(sample) && !state.usable.has(sample))
      cell.classList.toggle('tk-six-clip', state.usable.has(sample) && !state.kept.has(sample))
    }
  })
  let reach = Number.NaN
  sc.tick(s => {
    const beat = Math.max(0, s.beat)
    const from = reductions[Math.max(0, beat - 1)]!.step.radius
    const to   = reductions[beat]!.step.radius
    const ease = s.p(beat, PACE.ring, 0, smoothstep)
    const now  = Math.round(svg.lerp(from, to, ease) / NARRATED.pass.radius * r * 10) / 10
    if (now !== reach) ring.r.baseVal.value = reach = now
  })
  return face
}

/**
 * Holds the map centered and larger on the first three beats, easing it to
 * its place at the left on the median's.
 */
function slid(sc: Scene, face: SVGGElement): void {
  const [mx, my] = [800 - FACE.cx * FACE.large, 520 - FACE.cy * FACE.large]
  const shift    = face.transform.baseVal.appendItem(sc.svg.createSVGTransform())
  const grow     = face.transform.baseVal.appendItem(sc.svg.createSVGTransform())
  let moved      = Number.NaN
  sc.tick(s => {
    const q = s.p(3, 0.9, 0, smoothstep)
    if (q === moved) return
    moved = q
    shift.setTranslate(svg.lerp(mx, 0, q), svg.lerp(my, 0, q))
    grow.setScale(svg.lerp(FACE.large, 1, q), svg.lerp(FACE.large, 1, q))
  })
}

/**
 * Where a bin's middle stands on the axis, from -30 to 30 centimeters off the
 * median.
 */
const xOf = (bin: number): number => BINS.x0 + (bin + 30.5) * (BINS.x1 - BINS.x0) / 60

/**
 * Slide 6, From a Pass to One Height, in six beats, each one setting of the
 * widget: the pass at its gauge, within 5 km, out to sea of the coastline, the
 * median, clipped at two spreads, and three uncertainties.
 */
export const REDUCTION: Slide = {
  beats : [
    `Pass ${NARRATED.pass.number} at ${NARRATED.pass.gauge}`, 'Within 5 km', 'Out to sea of the coastline',
    'The median', 'Clipped at two spreads', 'Three uncertainties'
  ],
  cls   : 'tk-reduction',
  name  : 'From a Pass to One Height',

  draw(sc) {
    const reductions               = states()
    const { cycle, gauge, number } = NARRATED.pass
    heading(sc, `Pass ${number} · Cycle ${cycle} · ${gauge}`, 'From a Pass to One Height')
    slid(sc, mapped(sc, reductions))
    beaded(sc, reductions)
    axis(sc)
    clipped(sc, reductions)
    readout(sc, reductions, BINS.x1, 250)
  }
}
