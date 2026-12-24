/**
 * The plots in slide 4's ledger of what each study found, each drawn into an
 * open entry and moved by the moments the entry's study is spoken at.
 */
import { type Point, clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import { glyph } from './glyph.ts'
import { fx, prog } from './motion.ts'
import type { Moment } from './studies.ts'

/**
 * Where a plot draws.
 */
export interface Box {
  h: number
  w: number
  x: number
  y: number
}

/**
 * A plot drawn into `parent`, returning the step that moves it from the
 * moments `lapse` reads.
 */
type Plot = (sc: Scene, parent: Element, box: Box, lapse: (key: Moment) => number) => () => void

/**
 * The point `a` along the axis `along` and `b` off the cross coordinate `at`, as
 * a path writes it.
 */
const pointOn = (along: 'x' | 'y', at: number, a: number, b: number): string =>
  along === 'x' ? `${fx(a)} ${fx(at + b)}` : `${fx(at + b)} ${fx(a)}`

/**
 * A slim filled head as a path, its tip at `tip` along the axis `along` at the
 * cross coordinate `at`, pointing toward smaller values where `dir` is above
 * zero.
 */
function arrowhead(along: 'x' | 'y', at: number, tip: number, dir: number): string {
  const point = (a: number, b: number): string => pointOn(along, at, a, b)
  return `M${point(tip, 0)}L${point(tip + dir * 16, -5.5)}Q${point(tip + dir * 12.5, 0)} ${point(tip + dir * 16, 5.5)}Z`
}

/**
 * A dimension as slide 3 draws one: a shaft stopping short of two slim filled
 * heads with a witness tick across each end, from `from` to `to` along the
 * axis `along` at the cross coordinate `at`.
 */
function dimension(along: 'x' | 'y', at: number, from: number, to: number): { heads: string; line: string } {
  const k = Math.sign(to - from)
  const point = (a: number, b: number): string => pointOn(along, at, a, b)
  return {
    heads: arrowhead(along, at, from, k) + arrowhead(along, at, to, -k),
    line: `M${point(from + k * 11.2, 0)}L${point(to - k * 11.2, 0)}M${point(from, -10)}L${point(from, 10)}M${point(to, -10)}L${point(to, 10)}`
  }
}

/**
 * The Park–Miller generator of numbers between zero and one from `seed`, whose
 * run gives the gauge's record its shape.
 */
function recordNoise(seed: number): () => number {
  let state = seed
  return () => (state = (state * 16_807) % 2_147_483_647) / 2_147_483_647
}

/**
 * A polyline through `list` as a path.
 */
const path = (list: readonly Point[]): string => `M${list.map(([x, y]) => `${fx(x)} ${fx(y)}`).join('L')}`

/**
 * A dimension of `from` to `to` drawn into a group of its own under `parent`.
 */
function dimensioned(sc: Scene, parent: Element, along: 'x' | 'y', at: number, from: number, to: number): SVGGElement {
  const group = sc.g({}, parent)
  const { heads, line } = dimension(along, at, from, to)
  sc.el('path', { class: 'tk-axis tk-axis-ink tk-axis-span', d: line }, group)
  sc.el('path', { class: 'tk-ink-fill', d: heads }, group)
  return group
}

export const PLOTS: Record<string, Plot> = {
  hay(sc, parent, box, lapse) {
    const base = box.y + box.h
    const top = box.y + 30
    const x = (v: number): number => box.x + ((v + 8) / 16) * box.w
    const bars = Array.from({ length: 14 }, (_, k) => {
      const v = -8 + ((k + 0.5) * 16) / 14
      const h = (base - top - 8) * Math.exp(-0.5 * ((v + 1) / 3.3) ** 2)
      const part = sc.el(
        'rect',
        { class: 'tk-bar', height: h, rx: 2, width: box.w / 14 - 3, x: x(-8 + (k * 16) / 14) + 1.5, y: base - h },
        parent
      )
      return { distance: Math.abs(v), part }
    })
    sc.el('path', { class: 'tk-axis', d: `M${box.x} ${base}H${box.x + box.w}` }, parent)
    sc.el('path', { class: 'tk-axis tk-axis-ink tk-axis-dash', d: `M${fx(x(0))} ${top}V${base}` }, parent)
    const mean = sc.g({}, parent)
    sc.el('path', { class: 'tk-axis tk-axis-ink tk-axis-mean', d: `M0 ${top + 4}V${base}` }, mean)
    sc.el('path', { class: 'tk-ink-fill', d: `M-7 ${top - 8}h14l-7 11z` }, mean)
    const spread = dimensioned(sc, parent, 'x', top - 18, x(-4.3), x(2.3))
    const mid = (x(-4.3) + x(2.3)) / 2
    return () => {
      for (const bar of bars) {
        const p = Math.max(0.001, prog(lapse('hay') - 0.2 - bar.distance * 0.05, 0.7, true))
        bar.part.setAttribute('transform', `translate(0 ${fx(base * (1 - p))}) scale(1 ${p.toFixed(3)})`)
      }
      mean.setAttribute('opacity', fx(prog(lapse('hay') - 0.6, 0.4)))
      mean.setAttribute('transform', `translate(${fx(lerp(x(0), x(-1), prog(lapse('low'), 0.9, true)))} 0)`)
      const p = Math.max(0.001, prog(lapse('spread'), 0.8, true))
      spread.setAttribute('transform', `translate(${fx(mid)} 0) scale(${p.toFixed(3)} 1) translate(${fx(-mid)} 0)`)
    }
  },
  fan(sc, parent, box, lapse) {
    const offsets = [-0.6, 0.45, -0.3, 0.65]
    const half = box.h / offsets.length / 2
    const rows = offsets.map((offset, k) => {
      const y = box.y + (box.h * (k + 0.5)) / offsets.length
      const gap = sc.el(
        'rect',
        { class: 'tk-gap', height: Math.abs(offset * half), width: box.w, x: box.x, y: Math.min(y, y + offset * half) },
        parent
      )
      sc.el('path', { class: 'tk-axis tk-axis-dash', d: `M${box.x} ${fx(y)}H${box.x + box.w}` }, parent)
      const line = sc.el(
        'path',
        { class: 'tk-study-line tk-study-fan', d: `M${box.x} ${fx(y)}H${box.x + box.w}` },
        parent
      )
      return { gap, line, offset: offset * half }
    })
    return () =>
      rows.forEach((row, k) => {
        const draw = Math.max(0.001, prog(lapse('fan') - 0.3 - k * 0.09, 0.7))
        const off = prog(lapse('konst') - k * 0.11, 0.9, true)
        row.line.setAttribute(
          'transform',
          `translate(0 ${fx(row.offset * off)}) translate(${box.x} 0) scale(${draw.toFixed(3)} 1) translate(${-box.x} 0)`
        )
        row.gap.setAttribute('opacity', fx(0.2 * off))
      })
  },
  ray(sc, parent, box, lapse) {
    const random = recordNoise(23)
    const mid = box.y + box.h * 0.34
    const jump = box.h * 0.36
    const dx = box.w / 32
    const points = Array.from({ length: 33 }, (_, k): Point => [box.x + k * dx, mid + (random() - 0.5) * box.h * 0.12])
    sc.el('path', { class: 'tk-study-line tk-study-dotted', d: `M${box.x} ${fx(mid)}H${box.x + box.w}` }, parent)
    const first = sc.el('path', { class: 'tk-record', d: path(points.slice(0, 18)), pathLength: 1 }, parent)
    const later = sc.g({}, parent)
    const second = sc.el('path', { class: 'tk-record', d: path(points.slice(17)), pathLength: 1 }, later)
    const bar = dimensioned(sc, parent, 'y', Math.round(points[17]![0] + 10), mid, mid + jump)
    return () => {
      for (const [part, v] of [
        [first, prog(lapse('ray') - 0.4, 1.3, true)],
        [second, prog(lapse('alt'), 1.3, true)]
      ] as const) {
        part.style.strokeDasharray = `${v.toFixed(4)} 2`
        part.style.opacity = fx(clamp(v * 20))
      }
      const j = prog(lapse('jumps'), 0.9, true)
      later.setAttribute('transform', `translate(0 ${fx(jump * j)})`)
      bar.setAttribute('opacity', fx(clamp(j * 3)))
    }
  },
  ours(sc, parent, box, lapse) {
    const cx = box.x + box.w / 2
    const gy = box.y + box.h - 20
    const track = box.y + 12
    const [from, to] = [box.x + 30, box.x + box.w - 30]
    const end = box.x + box.w
    sc.el(
      'path',
      {
        class: 'tk-study-line tk-study-dotted tk-study-track',
        d: `M${box.x} ${track}H${fx(end - 11.2)}`,
        opacity: 0.6
      },
      parent
    )
    sc.el('path', { class: 'tk-study-head', d: arrowhead('x', track, end, -1), opacity: 0.6 }, parent)
    const done = sc.el('path', { class: 'tk-study-line' }, parent)
    const beam = sc.el('path', { class: 'tk-study-line tk-study-beam' }, parent)
    const craft = sc.g({ class: 'tk-study-craft' }, parent)
    site.craft(sc.g({ transform: `translate(0 ${track})` }, craft), 0.5)
    const level = sc.el('path', { class: 'tk-study-line', d: `M${box.x + 6} ${gy - 30}H${box.x + box.w - 6}` }, parent)
    glyph(sc, 'pier', sc.g({ transform: `translate(${cx} ${gy}) scale(1.3)` }, parent))
    return () => {
      const share = (((lapse('none') % 4.2) + 4.2) % 4.2) / 4.2
      const x = lerp(from, to, share)
      const shown = prog(share, 0.12, true) * (1 - prog(share - 0.88, 0.12, true))
      craft.setAttribute('transform', `translate(${fx(x)} 0)`)
      craft.setAttribute('opacity', fx(shown))
      done.setAttribute('d', `M${box.x} ${track}H${fx(x)}`)
      done.setAttribute('opacity', fx(0.6 * shown))
      beam.setAttribute('d', `M${fx(x)} ${box.y + 30}V${gy - 16}`)
      beam.style.opacity = fx(prog(lapse('level'), 0.7) * shown * (1 - prog(Math.abs(x - cx) - 18, 46, true)))
      beam.style.strokeDashoffset = fx(-lapse('none') * 18)
      const lv = Math.max(0.001, prog(lapse('scratch'), 0.9, true))
      level.setAttribute('transform', `translate(${box.x + 6} 0) scale(${lv.toFixed(3)} 1) translate(${-box.x - 6} 0)`)
    }
  }
}
