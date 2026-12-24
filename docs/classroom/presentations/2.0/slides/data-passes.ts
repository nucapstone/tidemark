/**
 * The passes slide 6 lays over its map: each live gauge's, its swaths cut to
 * the share of its track already flown, in the order SWOT flies them, and
 * the craft that flies the latest of them.
 */
import { type Box, type Point, distance, lerp, polygon } from '@tidemark/kit/drawing'

import * as schedule from '../../../../.vitepress/lib/shared/schedule/schedule.ts'
import type { Scene } from '../../beats/scene.ts'
import { ACTIVE } from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'
import { uncovered } from './data-wash.ts'
import { glide } from './eased.ts'
import { fx, put, styled } from './motion.ts'
import { run } from './timeline.ts'

/**
 * The passes in a cycle and the seconds a pass takes to lay its swaths.
 */
const CYCLE = { passes: 584, swath: 0.9 } as const
/**
 * The number of each pass that covers a live gauge, in the order SWOT flies
 * them.
 */
export const NUMBERS = [...new Set(ACTIVE.flatMap(gauge => gauge.numbers))].toSorted((a, b) => a - b)

/**
 * Where the craft of pass `number` stands on the plate once a share of its track
 * is flown, the share taken in longitude and latitude, so under Mercator the
 * point stands south of the same share of the way between the plate's ends.
 */
export function flownOn(ch: site.Plated, number: number): (share: number) => Point {
  const { track } = schedule.PASSES.get(number)!
  const [[west, south], [east, north]] = [track[0]!, track.at(-1)!]
  return share => ch.degrees([lerp(west, east, share), lerp(south, north, share)])
}

/**
 * A pass's two half swaths on the plate, each as its four corners, so its edges
 * run straight from one corner to the next.
 */
export const halvesOn = (ch: site.Plated, number: number): Point[][] =>
  site.SWATH_OF.get(number)!.map(outline => {
    const half = outline.length / 2
    return [outline[0]!, outline[half - 1]!, outline[half]!, outline.at(-1)!].map(ch.degrees)
  })

/**
 * The wash over the ground of `box` no pass's swaths reach.
 */
export function shadeOf(sc: Scene, ch: site.Plated, box: Box): SVGPathElement {
  const swaths = NUMBERS.flatMap(number => halvesOn(ch, number))
  return sc.el('path', { class: 'tk-dt-shade', d: uncovered(box, swaths), opacity: 0 }, ch.world)
}

/**
 * The corners of what a convex polygon keeps where `past`, which changes evenly
 * along each side, is at most zero.
 */
export function cut(corners: readonly Point[], past: (corner: Point) => number): Point[] {
  return corners.flatMap((from, k): Point[] => {
    const to = corners[(k + 1) % corners.length]!
    const [here, there] = [past(from), past(to)]
    const kept = here <= 0 ? [from] : []
    if (here <= 0 === there <= 0) return kept
    const share = here / (here - there)
    return [...kept, [lerp(from[0], to[0], share), lerp(from[1], to[1], share)]]
  })
}

/**
 * Draws a pass's swaths, the `halves` on their `paths`, as far as the share of
 * its track already flown, cut across the track where the craft stands.
 */
function growth(
  ch: site.Plated,
  halves: readonly (readonly Point[])[],
  number: number,
  paths: readonly Element[]
): (share: number) => void {
  const [[ax, ay], [bx, by]] = site.endsOf(ch, number)
  const length = distance([ax, ay], [bx, by])
  const flown = flownOn(ch, number)
  const along = ([x, y]: Point): number => ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length
  let drawn = 1
  return share => {
    if (share <= 0 || share === drawn) return
    drawn = share
    const far = share < 1 ? distance([ax, ay], flown(share)) : Infinity
    for (const [k, path] of paths.entries()) {
      const kept = share < 1 ? cut(halves[k]!, corner => along(corner) - far) : halves[k]!
      put(path, 'd', kept.length > 0 ? polygon(kept) : '')
    }
  }
}

/**
 * The passes on the plate, landing from `from` to `to`: the second each starts
 * laying its swaths, their painter at `now`, and the craft, drawn on the
 * plate's top once called, with the plate standing at `origin` on the stage.
 */
export function passesOf(sc: Scene, ch: site.Plated, from: number, to: number) {
  const passes = NUMBERS.map(number => {
    const group = sc.g({}, ch.world)
    group.style.display = 'none'
    const halves = halvesOn(ch, number)
    const paths = halves.map(corners => sc.el('path', { class: 'tk-dt-swath', d: polygon(corners) }, group))
    const start = from + ((to - from) * (number - 1)) / CYCLE.passes
    return { group, grow: growth(ch, halves, number, paths), number, start }
  })
  return {
    starts: new Map(passes.map(pass => [pass.number, pass.start])),

    /**
     * The craft flying the latest pass still laying its swaths at `now`, placed
     * at their far edge with its boom level.
     */
    craft([left, top]: Point): (now: number) => void {
      const craft = site.craft(ch.top, 0.62)
      const tracks = passes.map(pass => flownOn(ch, pass.number))
      return now => {
        const flying = passes.findLastIndex(({ start }) => start < now && now < start + CYCLE.swath)
        put(craft, 'opacity', flying < 0 ? '0' : '1')
        if (flying < 0) return
        const [x, y] = tracks[flying]!(run(now, passes[flying]!.start, CYCLE.swath, glide))
        put(craft, 'transform', `translate(${fx(left + x)} ${fx(top + y)})`)
      }
    },

    paint(now: number): void {
      for (const pass of passes) {
        const share = run(now, pass.start, CYCLE.swath, glide)
        styled(pass.group, 'display', share > 0 ? '' : 'none')
        pass.grow(share)
      }
    }
  }
}
