/**
 * Slide 9's readout in the right column: the count of targets and the line
 * naming it, each giving way to the next as the speaker moves from all
 * seventeen to the ten within 5 cm of offset, the eight that also keep their
 * spread, the nine that miss, and the four that miss by tens of centimeters.
 */
import type { Scene } from '../../beats/scene.ts'
import { alpha, fx } from './motion.ts'
import { glide, lift } from './targets-motion.ts'
import { run } from './timeline.ts'
import { SAID } from './targets-said.ts'

const X = 900
const Y = 275

/**
 * One readout: its figure and tone, the lines under it, and the second each
 * line comes in.
 */
interface Readout {
  count: string
  from: number
  lines: readonly (readonly [string, number])[]
  tone: string
  until: number
}

const READOUTS: readonly Readout[] = [
  {
    count: '17',
    from: SAID.seventeen,
    lines: [['low-cost gauges, our targets', SAID.seventeen + 0.2]],
    tone: 'tk-is-ink',
    until: SAID.ten
  },
  {
    count: '10 of 17',
    from: SAID.ten,
    lines: [['land within 5 cm of offset', SAID.ten + 0.15]],
    tone: 'tk-is-toronto',
    until: SAID.eight
  },
  {
    count: '8 of 17',
    from: SAID.eight,
    tone: 'tk-is-toronto',
    until: SAID.nine,
    lines: [
      ['also keep their spread within 5 cm,', SAID.eight + 0.15],
      ['the median absolute deviation', SAID.median]
    ]
  },
  {
    count: '9 of 17',
    from: SAID.nine,
    lines: [['miss on one measure or both', SAID.nine + 0.15]],
    tone: 'tk-is-apricot',
    until: SAID.four
  },
  {
    count: '4 of 17',
    from: SAID.four,
    tone: 'tk-is-apricot',
    until: Infinity,
    lines: [
      ['miss by tens of centimeters or more,', SAID.four + 0.15],
      ['worth a closer look', SAID.closer]
    ]
  }
]

/**
 * A figure's count in its tone and its "of 17" in the quiet ink.
 */
function figure(sc: Scene, readout: Readout): SVGTextElement {
  const [count, rest] = readout.count.split(' of ')
  const node = sc.text(X, Y, '', 'tk-fig-m tk-tg-count', { opacity: 0 })
  sc.el('tspan', { class: readout.tone, text: count }, node)
  if (rest) sc.el('tspan', { class: 'tk-is-quiet', text: ` of ${rest}` }, node)
  return node
}

/**
 * The readouts, and a painter showing the one the speaker stands at on
 * `now`, the first counting up to seventeen.
 */
export function figures(sc: Scene) {
  const parts = READOUTS.map(readout => ({
    lines: readout.lines.map(([words, at], j) => ({
      at,
      node: sc.text(X, 333 + j * 44, words, `tk-lede ${j ? readout.tone : 'tk-is-ink'}`, { opacity: 0 })
    })),
    node: figure(sc, readout),
    readout
  }))
  const first = parts[0]!.node.firstElementChild!
  return {
    paint(now: number): void {
      parts.forEach(({ lines, node, readout }, k) => {
        const gone = 1 - run(now, readout.until - 0.2, 0.2, glide)
        if (k === 0) lift(node, now - readout.from, 16)
        else {
          const p = run(now, readout.from, 0.5, glide)
          alpha(node, p)
          node.setAttribute('transform', `translate(0 ${fx(12 * (1 - p))})`)
        }
        alpha(node, Number(node.getAttribute('opacity')) * gone)
        for (const { at, node: line } of lines) {
          lift(line, now - at, 10)
          alpha(line, Number(line.getAttribute('opacity')) * gone)
        }
      })
      first.textContent = String(Math.round(17 * run(now, SAID.seventeen, 0.9, glide)))
    }
  }
}
