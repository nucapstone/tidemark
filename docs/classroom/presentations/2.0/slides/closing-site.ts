/**
 * The last pass prints the site's QR code across its tile. The replay
 * command types itself in below the address.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { H, W } from '../../stage/schemas.ts'
import { monoWidth } from '../../stage/type.ts'
import { RECORDING, SAID, taken } from './closing-said.ts'
import { lift } from './eased.ts'
import * as move from './motion.ts'
import { EASE, run } from './timeline.ts'

const BLUE = 'var(--tm-link)'
const CELL = 7
const LEFT = 84
const PALE = 'var(--tm-toronto-pale)'
/**
 * The fixed code for https://tidemark.fyi in the recording, version 2
 * with error correction M and mask 0. Each 1 is a pale square.
 */
const ROWS = [
  '1111111000100011001111111',
  '1000001010001011001000001',
  '1011101001010011001011101',
  '1011101001111010001011101',
  '1011101011101101101011101',
  '1000001000100101101000001',
  '1111111010101010101111111',
  '0000000000101110000000000',
  '1010101000111101100010010',
  '1010010111110000111000001',
  '1111011101110010100010111',
  '1111000100011110000000010',
  '0001101001110010011101011',
  '0000100011110000111001001',
  '1010101011000100011100111',
  '0111110000010001010010010',
  '1011111111001000111111000',
  '0000000010111101100011011',
  '1111111000011011101011011',
  '1000001000101110100011010',
  '1011101010010010111111011',
  '1011101000010010000111100',
  '1011101011000101000010001',
  '1000001001110001100011010',
  '1111111011101001111100011'
] as const
const TOP = 572
const WIDTH = (ROWS.length + 8) * CELL
const RIGHT = LEFT + WIDTH + 40
const CROSSING = SAID.command - SAID.reproduces

/**
 * A bright line runs west to east, with a wash trailing it.
 */
function crossing(sc: Scene) {
  const wash = sc.el('linearGradient', { id: sc.id('wash'), x1: 0, x2: 1, y1: 0, y2: 0 }, sc.defs)
  for (const offset of [0, 1]) {
    sc.el('stop', { offset, 'stop-color': 'var(--tk-toronto)', 'stop-opacity': offset * 0.16 }, wash)
  }
  const sweep = sc.g()
  sc.el('rect', { fill: `url(#${wash.id})`, height: H, width: 180, x: -180, y: 0 }, sweep)
  sc.el('path', { d: `M0 0V${H}`, fill: 'none', stroke: BLUE, 'stroke-width': 2.5 }, sweep)
  return (now: number): number => {
    const p = run(now, SAID.reproduces, CROSSING, EASE.line)
    const x = lerp(-20, W + 40, p)
    move.alpha(sweep, move.keyed([0, 1, 1, 0], p))
    move.place(sweep, x, 0)
    return x
  }
}

/**
 * The prompt and the typed command. The cursor follows the text in
 * JetBrains Mono, blinks after the last letter, then stays off.
 */
function replay(sc: Scene) {
  const group = sc.g()
  const size = 24
  const glyph = monoWidth('0', size, 0)
  const y = TOP + 176
  const x = RIGHT + size * 1.1
  sc.el(
    'path',
    {
      d: `M${RIGHT} ${y - size * 0.62}l7.2 7.2l-7.2 7.2`,
      fill: 'none',
      stroke: 'var(--tk-celadon)',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-width': 3
    },
    group
  )
  const line = sc.text(x, y, '', 'tk-mono', { style: 'white-space:pre' }, group)
  const parts = [
    ['tidemark', 'fill:var(--tm-ink);font-weight:600'],
    [' replay', `fill:${BLUE}`],
    [' <tag>', 'fill:var(--tm-apricot-text)']
  ] as const
  const letters = parts.flatMap(([token, style]) => [...token].map(text => sc.el('tspan', { style, text }, line)))
  const cursor = sc.el(
    'rect',
    {
      fill: BLUE,
      height: size * 1.06,
      rx: 2,
      width: glyph,
      y: y - size * 0.82
    },
    group
  )
  const typed = (letters.length - 1) * 0.04 + 0.09
  const blink = SAID.replay + typed + 0.2
  const end = blink + Math.floor((taken(RECORDING.total) - blink) / 1.06) * 1.06
  return (now: number): void => {
    move.alpha(group, run(now, SAID.release, 0.28))
    const count = Math.round(letters.length * run(now, SAID.replay, typed, EASE.line))
    cursor.setAttribute('x', move.fx(x + count * glyph))
    const phase = ((now - blink) / 1.06) % 1
    const on = now < blink ? 1 : move.keyed([1, 1, 0, 0], phase)
    move.alpha(cursor, now >= SAID.release + 0.2 && now < end ? on : 0)
    letters.forEach((letter, i) => move.alpha(letter, run(now, SAID.replay + i * 0.04, 0.09, EASE.line)))
  }
}

/**
 * The sweep reveals each square when it reaches its center. A second
 * wave crosses the squares on “findings”, in reading order.
 */
function squares(sc: Scene, parent: Element) {
  const dots = ROWS.flatMap((row, i) =>
    [...row].flatMap((bit, j) => {
      if (bit === '0') return []
      const x = LEFT + (4 + j) * CELL
      const y = TOP + (4 + i) * CELL
      const cx = x + CELL / 2
      const from = SAID.reproduces + (CROSSING * (cx + 20)) / (W + 60)
      const node = sc.el('rect', { fill: PALE, height: CELL + 0.4, width: CELL + 0.4, x, y }, parent)
      return [{ cx, cy: y + CELL / 2, from, node }]
    })
  )
  let last = Number.NaN
  return (now: number): void => {
    const at = Math.min(now, SAID.findings + 0.17 + 0.32 + dots.length * 0.002)
    if (last === at) return
    if (last < SAID.reproduces && at < SAID.reproduces) return
    dots.forEach(({ cx, cy, from, node }, i) => {
      const pulse = SAID.findings + 0.17 + i * 0.002
      if (last < from && at < from) return
      if (last >= from + 0.32 && at >= from + 0.32 && last < pulse && at < pulse) return
      if (last >= pulse + 0.32 && at >= pulse + 0.32) return
      const p = run(at, from, 0.32)
      const k = move.keyed([1, 0.8, 1], run(at, pulse, 0.32, EASE.line))
      const scale = (0.2 + 0.8 * p) * k
      move.scaled(node, scale, scale, cx, cy)
      move.alpha(node, p)
    })
    last = at
  }
}

/**
 * The tile stays dark in both color schemes. The passing line uncovers
 * its ground ahead of the squares, and the address follows on beat two.
 */
export function site(sc: Scene) {
  const clip = sc.el('clipPath', { id: sc.id('tile') }, sc.defs)
  const edge = sc.el('rect', { height: WIDTH + 4, x: LEFT - 2, y: TOP - 2 }, clip)
  const tile = sc.g()
  sc.el(
    'rect',
    {
      'clip-path': `url(#${clip.id})`,
      fill: 'color-mix(in srgb,var(--tm-toronto-night) 46%,var(--tm-dark-sink))',
      height: WIDTH,
      rx: 14,
      stroke: `color-mix(in srgb,${PALE} 26%,var(--tm-toronto-night))`,
      'stroke-width': 1.5,
      width: WIDTH,
      x: LEFT,
      y: TOP
    },
    sc.g({ 'data-tx-land': 'tile' }, tile)
  )
  const code = squares(sc, tile)
  const address = sc.text(
    RIGHT - 3,
    TOP + 104,
    'tidemark.fyi',
    'tk-fig',
    {
      style: `font-size:76px;fill:${BLUE}`
    },
    tile
  )
  const command = replay(sc)
  const pass = crossing(sc)
  return (now: number): void => {
    edge.setAttribute('width', move.fx(clamp(pass(now) - LEFT + 2, 0, WIDTH + 4)))
    code(now)
    command(now)
    lift(address, now, SAID.site, 18, 0.24, 0.9)
  }
}
