import * as svg from '@tidemark/kit/drawing'

import { seaIn }  from '../drawing/drawings.ts'
import * as marks from '../drawing/marks.ts'

/**
 * The box each instrument's scene is drawn in.
 */
const SCENE: svg.Box = [0, 0, 360, 100]

/**
 * The water's surface across a scene, a long swell under a short one.
 */
const sea = (x: number): number => 70 + 2.2 * Math.sin(x / 32) + Math.sin(x / 12 + 1)

/**
 * A scene drawn in the site's own marks, its gradients scoped to it.
 */
const scene = (named: string, children: readonly string[]): string =>
  svg.scoped(svg.root(SCENE, { 'aria-hidden': 'true', 'class': 'tr tm-clone-scene' }, children), named)

/**
 * A table of `rows` rules at `x` and `y`, `w` wide and `high` tall, under a
 * band across its head.
 */
const table = (x: number, y: number, w: number, high: number, rows: number): string => [
  svg.el('rect', { class: 'tm-clone-sheet', height: high, rx: 2, width: w, x, y }),
  svg.el('rect', { class: 'tm-clone-band', height: Math.min(5, high / 4), rx: 2, width: w, x, y }),
  ...Array.from({ length: rows }, (_, row) => svg.el('path', {
    class : 'tm-clone-rule',
    d     : svg.level(y + 8 + row * (high - 10) / rows, x + 3, x + w - 3)
  }))
].join('')

/**
 * A folder with a sheet showing above it, at `x` and `y`.
 */
const folder = (x: number, y: number): string => [
  svg.el('path', { class: 'tm-clone-paper', d: `M${x + 4} ${y + 2} h12 v-3 h8 v3 h4 v14 h-24 z` }),
  svg.el('path', { class: 'tm-clone-sheet', d: `M${x} ${y + 5} h9 l3 3 h16 v18 h-28 z` })
].join('')

/**
 * A file with its corner folded over, at `x` and `y`.
 */
const file = (x: number, y: number): string => [
  svg.el('path', { class: 'tm-clone-sheet', d: `M${x} ${y} h12 l5 5 v19 h-17 z` }),
  svg.el('path', { class: 'tm-clone-fold', d: `M${x + 12} ${y} v5 h5` })
].join('')

/**
 * What each kind of data a clone keeps holds, drawn small enough for its
 * tile's well, under the name the site files the kind under: a table of rows,
 * a folder per gauge, a file per pass beside a table, and the schedule's
 * tables.
 */
export const INSIDE: Readonly<Record<string, string>> = Object.fromEntries(Object.entries({
  catalog  : [table(38, 8, 44, 40, 5)],
  passes   : [file(16, 14), file(28, 18), file(40, 22), table(70, 14, 34, 32, 3)],
  schedule : [0, 1, 2, 3, 4].map(index => table(8 + index * 21.5, 16 + (index % 2) * 6, 18, 24, 2)),
  series   : [folder(10, 18), folder(46, 18), folder(82, 18)]
}).map(([key, drawn]) => [key, svg.el('svg', { viewBox: '0 0 120 56' }, drawn)]))

/**
 * The instrument each side of the comparison reads, drawn in the site's own
 * marks over its water: a gauge on its pier, and the satellite over its two
 * swaths.
 */
export const SCENES: Readonly<Record<string, string>> = {
  gauge     : scene('pier', [...seaIn(SCENE, sea, 4), ...marks.gauge({ deck: 26, reach: 74, water: sea(160), x: 160 })]),
  satellite : scene('orbit', [...marks.swath([180, 24], sea, { nadir: 12, reach: 96 }), ...seaIn(SCENE, sea, 4), marks.craft([180, 24])])
}
