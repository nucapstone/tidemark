/**
 * Slide 9's callouts for the far four: each target's name and offset on one
 * chip, its fill deepening with the miss, on the land side of the coast and
 * joined to its mark by a leader that stops short of it.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { drawn, fx } from './motion.ts'
import { glide, lift } from './targets-motion.ts'
import { run } from './timeline.ts'
import { type Target, signed } from './targets-data.ts'
import { SAID } from './targets-said.ts'
import { FAR } from './targets-states.ts'

const HIGH = 44
const RIGHT = 1552

/**
 * Where each card stands: its anchor's place across and down, and whether the
 * card starts or ends there.
 */
const CARDS: Record<string, readonly [number, number, 'end' | 'start']> = {
  Jonesport: [1400, 245, 'start'],
  'Jordan’s Pier': [1170, 405, 'start'],
  'Lindsey Brook': [900, 543, 'start'],
  Stonington: [1135, 458, 'end']
}

/**
 * The chip's Apricot share by the miss, from 47 cm at 16% to 255 cm at 42%.
 */
const tint = (miss: number): number => Math.round(16 + 26 * clamp(Math.log(miss / 47) / Math.log(255 / 47)))

/**
 * One card and its leader to the mark at `site`.
 */
function card(sc: Scene, parent: Element, target: Target, site: readonly [number, number]) {
  const [x, y, side] = CARDS[target.name]!
  const words = target.name.toUpperCase()
  const offset = signed(target.off)
  const width = words.length * 15 * 0.6 * 1.12 + 14 + offset.length * 26 * 0.6 + 32
  const slot = Math.max(target.name.length * 13, offset.length * 15.8) + 36
  const left = Math.min((side === 'end' ? x - slot : x) + (slot - width) / 2, RIGHT - width)
  const mid = [left + width / 2, y + 13] as const
  const ex = site[0] - mid[0]
  const ey = site[1] - mid[1]
  const d = Math.hypot(ex, ey)
  const edge = Math.min(width / 2 / Math.max(Math.abs(ex), 1e-6), HIGH / 2 / Math.max(Math.abs(ey), 1e-6)) + 6 / d
  const stop = (d - 18) / d
  const lead = sc.el(
    'path',
    {
      class: 'tk-tg-leader',
      d: `M${fx(mid[0] + ex * edge)} ${fx(mid[1] + ey * edge)}L${fx(mid[0] + ex * stop)} ${fx(mid[1] + ey * stop)}`,
      opacity: 0,
      pathLength: 1,
      'stroke-width': 1.6
    },
    parent
  )
  const group = sc.g({ opacity: 0 }, parent)
  const chip = { height: HIGH, rx: HIGH / 2, width: fx(width), x: fx(left), y: fx(mid[1] - HIGH / 2) }
  sc.el('rect', { class: 'tk-tg-chip', ...chip }, group)
  sc.el('rect', { class: 'tk-tg-tint', ...chip, style: `--tint:${tint(target.miss)}%` }, group)
  sc.text(left + 16, mid[1] + 5.5, words, 'tk-tg-name', {}, group)
  sc.text(left + width - 16, mid[1] + 9, offset, 'tk-tg-off', { 'text-anchor': 'end' }, group)
  return { group, lead }
}

/**
 * The four cards, and a painter bringing each in as the far four are named.
 */
export function callouts(sc: Scene, parent: Element, sites: ReadonlyMap<Target, readonly [number, number]>) {
  const cards = FAR.map(target => card(sc, parent, target, sites.get(target)!))
  return {
    paint(now: number): void {
      cards.forEach(({ group, lead }, i) => {
        const at = SAID.four + i * 0.16
        lift(group, now - at, 8)
        drawn(lead, run(now, at + 0.15, 0.5, glide))
      })
    }
  }
}
