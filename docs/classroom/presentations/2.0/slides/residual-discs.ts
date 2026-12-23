/**
 * The datum chain's discs under slide 7's lens, one for each datum, level with
 * its row of the ledger and named, then the gauge's water and the residual
 * between it and the last datum.
 */
import type { Scene } from '../../beats/scene.ts'
import { lift as sprungUp, sprung } from './eased.ts'
import { drawn, fx, popped, show } from './motion.ts'
import { pen, row } from './residual-ink.ts'
import { glide, LENS } from './residual-lens.ts'
import { RECORDING, SAID } from './residual-said.ts'
import { EASE, run } from './timeline.ts'

const DISC = { rx: 96, ry: 13 } as const
/**
 * How long after its datum is told each name rises: the first while its disc is
 * still coming down, and the rest once their discs have landed.
 */
const NAMED = [-0.1, 0.35, 0.35, 0.35, 0.35] as const
const NAMES = ['WGS 84', 'NAD83(2011)', 'GEOID18', 'EPOCH 2010.0', 'NAVD 88'] as const
export const BEAT5 = RECORDING.starts[4]!
/**
 * How far the tape's rows and the discs beside them scroll up, to make room for
 * the gauge's water.
 */
export const SCROLL = 128
/**
 * The second each of the five datums is told at.
 */
export const STOPS = [SAID.ellipsoid, SAID.north, SAID.geoid, SAID.land, SAID.thats] as const
export const WATER = row(5)

/**
 * A disc seen nearly edge on, centered on the lens at height `y`, its rim
 * wavering by `wave` as the geoid does.
 */
function disc(y: number, wave = 0, rx: number = DISC.rx, ry: number = DISC.ry): string {
  let d = ''
  for (let i = 0; i <= 72; i++) {
    const a = (2 * Math.PI * i) / 72
    d += `${i ? 'L' : 'M'}${fx(LENS.cx + rx * Math.cos(a))} ${fx(y + ry * Math.sin(a) + wave * Math.sin(5 * a))}`
  }
  return `${d}Z`
}

/**
 * How far the first levels have given way to the gauge's water at `now`.
 */
export const gone = (now: number): number => run(now, SAID.gauges - 0.9, 0.5, glide)

/**
 * How far the discs have scrolled up at `now`, over the same span as the
 * ledger's rows, leaving faster and settling longer.
 */
export const sunk = (now: number): number => SCROLL * run(now, SAID.gauges - 0.9, 0.8, glide)

/**
 * The datums as discs under the lens, each level with its ledger row and
 * named, the gauge's pool, and the gap between the last datum and the water.
 */
export function surface(sc: Scene) {
  const surf = sc.g({})
  const levels = NAMES.map((words, k) => {
    const group = sc.g({}, surf)
    if (k === 3) sc.el('path', { class: 'tk-rs-land', d: disc(row(3)) }, group)
    pen(
      sc,
      disc(row(k), k === 2 ? 5 : 0),
      `tk-rs-disc ${k === 1 ? 'tk-rs-quiet-s' : 'tk-rs-ink-s'}${k === 4 ? ' tk-rs-thick' : ''}`,
      group
    )
    return { group, name: sc.text(LENS.cx + DISC.rx + 18, row(k) + 8, words, 'tk-label-ink', {}, group) }
  })
  const bench = sc.el('circle', { class: 'tk-rs-bench', cx: LENS.cx + DISC.rx, cy: row(4), r: 8 }, levels[4]!.group)
  const pool = sc.g({}, surf)
  sc.el('path', { class: 'tk-rs-pool', d: disc(WATER, 0, 124, 16) }, pool)
  sc.text(LENS.cx + 124 + 18, WATER + 8, 'GAUGE', 'tk-label tk-is-celadon', {}, pool)
  const gapLine = pen(sc, `M${LENS.cx} ${row(4)}V${WATER}`, 'tk-rs-toronto-s tk-rs-gap', surf)
  const bead = sc.el('circle', { class: 'tk-rs-bead', cx: LENS.cx, cy: (row(4) + WATER) / 2, r: 9 }, surf)
  return { bead, bench, gapLine, levels, pool, surf }
}

/**
 * The discs at `now`, each coming down from the one above, the pool rising
 * under them, and the gap drawn between the last datum and the water.
 */
export function paintSurface(part: ReturnType<typeof surface>, now: number, lift: number): void {
  const away = gone(now)
  part.surf.setAttribute('transform', `translate(0 ${fx(-sunk(now))})`)
  show(part.surf, 1 - run(now, BEAT5 - 1.1, 0.6, glide))
  part.levels.forEach(({ group, name }, k) => {
    const came = run(now, STOPS[k]! - 0.4, 0.9, EASE.out)
    const base = came * (1 - (k < 4 ? 0.55 * run(now, STOPS[k + 1]! - 0.3, 0.4, glide) : 0))
    const target = k < 3 ? 0 : k === 3 ? 0.4 : base
    group.setAttribute('opacity', (base + (target - base) * away).toFixed(2))
    group.setAttribute('transform', `translate(0 ${fx(((k ? row(k - 1) : lift) - row(k)) * (1 - came))})`)
    sprungUp(name, now, STOPS[k]! + NAMED[k]!, 8)
  })
  popped(part.bench, sprung(now, STOPS[4] + 0.2, 0.3, 0.52), 0.2, LENS.cx + DISC.rx, row(4))
  const filled = run(now, SAID.gauges - 0.35, 0.9)
  part.pool.setAttribute('opacity', filled.toFixed(2))
  part.pool.setAttribute('transform', `translate(0 ${fx(90 * (1 - filled))})`)
  drawn(part.gapLine, run(now, SAID.residual - 0.2, 0.5, glide))
  popped(part.bead, sprung(now, SAID.residual + 0.2, 0.3, 0.52), 0.2, LENS.cx, (row(4) + WATER) / 2)
}
