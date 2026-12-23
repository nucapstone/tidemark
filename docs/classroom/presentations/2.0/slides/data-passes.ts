/**
 * The passes slide 6 lays over its map: each live gauge's, its swaths clipped
 * to the share of its track already flown, in the order SWOT flies them, and
 * the craft that flies the latest of them.
 */
import { type Point, distance, lerp, polygon } from '@tidemark/kit/drawing'

import * as schedule from '../../../../.vitepress/lib/shared/schedule/schedule.ts'
import type { Scene } from '../../beats/scene.ts'
import { ACTIVE } from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'
import { glide } from './eased.ts'
import { fx } from './motion.ts'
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
 * run straight as the talk's video draws them.
 */
export const halvesOn = (ch: site.Plated, number: number): Point[][] =>
  site.SWATH_OF.get(number)!.map(outline => {
    const half = outline.length / 2
    return [outline[0]!, outline[half - 1]!, outline[half]!, outline.at(-1)!].map(ch.degrees)
  })

/**
 * Clips a pass's swaths to the share of its track already flown, through a rect
 * laid along the track whose far edge follows the craft.
 */
function growth(ch: site.Plated, id: string, number: number): (share: number) => void {
  const [[ax, ay], [bx, by]] = site.endsOf(ch, number)
  const length = distance([ax, ay], [bx, by])
  const flown = flownOn(ch, number)
  const reach = 2000
  const turn = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
  ch.defs.insertAdjacentHTML(
    'beforeend',
    `<clipPath id="${id}"><rect x="${-reach}" y="${-reach}" height="${2 * reach}" width="0" transform="translate(${fx(ax)} ${fx(ay)}) rotate(${fx(turn)})"/></clipPath>`
  )
  const rect = ch.defs.lastElementChild!.firstElementChild!
  return share => {
    const along = share < 1 ? distance([ax, ay], flown(share)) : reach + length
    rect.setAttribute('width', fx(reach + along))
  }
}

/**
 * The passes on the plate, landing from `from` to `to`: the second each starts
 * laying its swaths, their painter at `now`, and the craft, drawn on the
 * plate's top once called, with the plate standing at `origin` on the stage.
 */
export function passesOf(sc: Scene, ch: site.Plated, from: number, to: number) {
  const passes = NUMBERS.map(number => {
    const id = sc.id(`grow${number}`)
    const group = sc.g({ 'clip-path': `url(#${id})`, opacity: '0' }, ch.world)
    for (const corners of halvesOn(ch, number))
      sc.el('path', { class: 'tk-dt-swath', d: polygon(corners) }, group)
    return { group, grow: growth(ch, id, number), number, start: from + ((to - from) * (number - 1)) / CYCLE.passes }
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
        craft.setAttribute('opacity', flying < 0 ? '0' : '1')
        if (flying < 0) return
        const [x, y] = tracks[flying]!(run(now, passes[flying]!.start, CYCLE.swath, glide))
        craft.setAttribute('transform', `translate(${fx(left + x)} ${fx(top + y)})`)
      }
    },

    paint(now: number): void {
      for (const pass of passes) {
        const share = run(now, pass.start, CYCLE.swath, glide)
        pass.group.setAttribute('opacity', share > 0 ? '1' : '0')
        pass.grow(share)
      }
    }
  }
}
