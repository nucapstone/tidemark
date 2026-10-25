/**
 * Slide 5, Where SWOT Sees Maine: the cycle's passes drawn as outlines on a map
 * open across the right of the frame, a faint lattice of them waiting from the
 * first beat. On the cycle's beat each half swath is laid down as a pale line
 * in the order it flies, on a clock that hurries through the quiet days, its
 * number where its track leaves the top, so the passes read as a lattice over
 * the coast rather than a fill. On the gap's beat the pass over the Kennebec
 * lights up, measured across its half swaths with the gap under its track, and
 * the day and the totals stand in a column at the left.
 */
import * as svg                             from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import type { Scene, Slide }                from '../../beats/scene.ts'
import * as gauges                          from '../../stage/gauges.ts'
import * as schemas                         from '../../stage/schemas.ts'
import * as site                            from '../../stage/site.ts'
import { opacityOf, ramp }                  from '../../stage/svg.ts'
import { CHIP, GLYPH, chip, heading, step } from '../../stage/type.ts'
import * as cycle                           from './cycle.ts'
import { GAP_PASS, measured }               from './gap.ts'
import { openMap }                          from './survey.ts'


/**
 * One pass as slide 5 draws it: its faint outline waiting from the first
 * beat, the set it flies in, its flight, its number, the day it flies, and
 * how far it had flown when last drawn.
 */
interface Flown {
  fly     : (progress: number) => void
  ghost   : SVGPathElement
  group   : SVGGElement
  number  : number
  shown   : number
  started : number
}

/**
 * The map open across the frame's right, its box, how far its left edge fades
 * into the ground, and the pad around the gauges it frames.
 */
const MAP = {
  box  : [480, 0, 1120, 900],
  fade : 300,
  pad  : 60
} as const satisfies { box: svg.Box, fade: number, pad: number }

/**
 * The column at the left: the day of the cycle on the cycle's beat, the
 * gauges in the gap on the gap's, and the totals on the last.
 */
function column(sc: Scene): SVGTextElement {
  const { left } = schemas.BOX
  const block    = sc.g()
  const day      = sc.text(left, 392, '1', 'tk-title text-ink', {}, block)
  sc.text(left, 434, `day of the ${cycle.NETWORK.days}-day cycle`, 'tk-small', {}, block)
  sc.at(1, block)
  const gapWords = sc.g()
  sc.text(left, 512, `${gauges.IN_GAP.length} gauges in the gap`, 'tk-small tk-is-gold', {}, gapWords)
  sc.text(left, 542, 'on the Kennebec', 'tk-small', {}, gapWords)
  sc.at(2, gapWords)
  cycle.TOTALS.forEach(([big, label], index) => {
    const total = sc.g()
    sc.text(left + 168, 628 + index * 68, big, 'tk-title-s tk-end text-ink', {}, total)
    sc.text(left + 190, 628 + index * 68, label, 'tk-small', {}, total)
    total.style.transitionDelay = `${index * 140}ms`
    sc.at(3, total, 'rise')
  })
  return day
}

/**
 * Each pass of the cycle on the map, its outline waiting faintly from the
 * first beat, where the transition into this slide lays it down, and giving
 * way to the pass's own as the pass flies, SWOT drawn large enough to follow,
 * and each gauge's dot, the gauges in the gap lighting up on the gap's beat.
 */
function flights(sc: Scene, ch: site.Plated): Flown[] {
  const outline = (number: number): string =>
    site.SWATH_OF.get(number)!.map(half => svg.polygon(half.map(ch.degrees))).join('')
  const flown = cycle.NETWORK.flights.map(pass => {
    const ghost = sc.el('path', { class: 'tk-swath-ghost', d: outline(pass.number) }, ch.under)
    const group = sc.g({}, ch.under)
    sc.el('path', { 'class': 'tk-swath-outline', 'd': outline(pass.number), 'data-pass': pass.number }, group)
    return {
      fly     : site.sweep(sc, ch, pass.number, group, 0.7),
      ghost   : ghost,
      group   : group,
      number  : pass.number,
      shown   : Number.NaN,
      started : pass.day
    }
  })
  for (const gauge of gauges.GAUGES) {
    const mark = gauges.gaugeDot(ch.P(gauge), gauge, ch.top, 5)
    if (gauges.IN_GAP.includes(gauge)) sc.on(beat => mark.classList.toggle('tk-gap-lit', beat >= 2))
  }
  return flown
}

/**
 * Flies the cycle on its warped clock from the cycle's beat, each pass over
 * one day, its outline giving way and its number standing once it has flown,
 * the day counting on. The cycle's first pass waits a little way in from
 * where it enters the frame, SWOT named beside it, until the cycle's beat
 * sets it flying on from there.
 */
function flying(
  sc    : Scene,
  ch    : site.Plated,
  flown : readonly Flown[],
  named : ReadonlyMap<Flown, SVGGElement | null>,
  day   : SVGTextElement
): void {
  const first = flown.reduce((one, other) => other.started < one.started ? other : one)
  const [[ax, ay], [bx, by]] = site.endsOf(ch, first.number)
  const [ox, oy] = ch.box
  // The first pass waits 100 inside the edge of the frame its track enters by.
  const start    = ay > by ? (oy + ay - (schemas.H - 100)) / (ay - by) : (100 - oy - ay) / (by - ay)
  const [sx, sy] = [ox + svg.lerp(ax, bx, start), oy + svg.lerp(ay, by, start)]
  sc.until(1, sc.text(sx + 64, sy + 7, 'SWOT', 'tk-label-ink'))
  let today = 0
  sc.tick(s => {
    const days = cycle.CLOCK.days(s.p(1, cycle.CLOCK.seconds, 0, cycle.gentle))
    for (const pass of flown) {
      const local = svg.clamp(days - pass.started)
      pass.fly(pass === first ? svg.lerp(start, 1, local) : local)
      if (local === pass.shown) continue
      pass.shown               = local
      pass.ghost.style.opacity = opacityOf(1 - local)
      named.get(pass)?.setAttribute('opacity', local >= 1 ? '1' : '0')
    }
    const now = Math.min(cycle.NETWORK.days, Math.floor(days) + 1)
    if (now !== today) day.textContent = String(today = now)
  })
}

/**
 * Each pass's number in a chip where its track leaves the map's faded top, a
 * dotted tick running down the track to where the swath begins to show, so
 * chip, tick, and swath lie on one line, two rows deep where they crowd. A
 * pass that leaves the top under the title, which runs on one line to about
 * 800, takes no chip.
 */
function numbered(sc: Scene, ch: site.Plated, flown: readonly Flown[]): Map<Flown, SVGGElement | null> {
  const xOn = (number: number, y: number): number => {
    const [[ax, ay], [bx, by]] = site.endsOf(ch, number)
    return ch.box[0] + ax + (bx - ax) * (y - ch.box[1] - ay) / (by - ay)
  }
  const numbers   = sc.g()
  const tall      = step('spaces', 12)
  const clear     = 3 * CHIP.pill.size * (GLYPH + CHIP.pill.track) + 2 * CHIP.pill.pad + step('spaces', 8)
  let [last, row] = [-1e9, 0]
  const sorted    = flown.toSorted((one, other) => xOn(one.number, 52) - xOn(other.number, 52))
  const named     = new Map(sorted.map(pass => {
    const top = xOn(pass.number, 52)
    if (top < 800) return [pass, null] as const
    row     = top - last < clear ? 1 - row : 0
    last    = top
    const y = 52 + row * (2 * tall + step('spaces', 8))
    const x = xOn(pass.number, y)
    if (!(x > ch.box[0] + 80 && x < 1470)) return [pass, null] as const
    const group = sc.g({ opacity: 0 }, numbers)
    sc.el('line', {
      class : 'tk-pass-tick',
      x1    : xOn(pass.number, y + tall + 4),
      x2    : xOn(pass.number, 150),
      y1    : y + tall + 4,
      y2    : 150
    }, group)
    chip(group, 'tint', x, y, String(pass.number), { anchor: 'middle', hue: '--tr-accent', tall })
    return [pass, group] as const
  }))
  // The map's top fades into the ground, so the pass numbers stand on quiet ground above the coast.
  const fade = sc.id('top')
  ramp('linearGradient', {
    id : fade,
    x1 : 0,
    x2 : 0,
    y1 : 0,
    y2 : 190
  }, [[0, 0.94], [0.6, 0.75], [1, 0]], sc.defs)
  numbers.before(svg.node('rect', {
    fill   : `url(#${fade})`,
    height : 190,
    width  : schemas.W - 480,
    x      : 480,
    y      : 0
  }))
  return named
}

/**
 * How many stage units a kilometer spans at `place` on the slide's map.
 */
export const kilometerAt = (place: gauges.Located): number =>
  site.kilometer(site.fitOf(MAP.box, gauges.GAUGES, MAP.pad), place)

/**
 * Slide 5, Where SWOT Sees Maine, in four beats: the gauges, one cycle, the
 * gap, and the totals.
 */
export const SWATHS: Slide = {
  beats : ['The gauges', 'One cycle', 'The gap', 'The totals'],
  cls   : 'tk-swaths',
  name  : 'Where SWOT Sees Maine',

  draw(sc) {
    const ch = openMap(sc, MAP.box, MAP.fade, MAP.pad)
    ch.group.classList.add('tk-map-cool')
    const flown = flights(sc, ch)
    const named = numbered(sc, ch, flown)
    // The title runs on one line over the map's faded corner, so it is set over the map and its fades.
    heading(sc, 'Data', 'Where SWOT sees Maine')
    const lit = flown.find(pass => pass.number === GAP_PASS)!
    sc.on(beat => lit.group.classList.toggle('tk-swath-lit', beat >= 2))
    measured(sc, ch, lit.number)
    flying(sc, ch, flown, named, column(sc))
  }
}
