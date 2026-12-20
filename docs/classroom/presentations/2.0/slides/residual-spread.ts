/**
 * Slide 7's first widget: the pass's kept heights as a histogram in 2 cm bins,
 * whose median holds while the strays, stacked on the bars and standing past
 * the axis's ends, drag the mean.
 */
import { mean } from 'd3-array'

import { median } from '../../../../.vitepress/lib/shared/heights/statistics.ts'
import { NARRATED } from '../../1.0/talk/pass.ts'
import type { Scene } from '../../beats/scene.ts'
import { fx, drawn, rise, scaled, show } from './motion.ts'
import { CARD, HEAD, LEFT, RIGHT, pen } from './residual-ink.ts'
import { SAID } from './residual-said.ts'
import { EASE, run } from './timeline.ts'

/**
 * The axis's heights in meters and its bins, and the box the bars stand in.
 */
const AXIS = { bin: 0.02, high: -23.6, low: -24.4 } as const
const BINS = Math.round((AXIS.high - AXIS.low) / AXIS.bin)
const BASE = CARD.bottom - 58
const FROM = LEFT + 24
const TO = RIGHT - 24
const TALL = 140

/**
 * The pass's heights: the kept samples, and the strays, the samples within
 * the ring the coast cut leaves out.
 */
function heights() {
  const within = NARRATED.selected({ ...NARRATED.defaults, radius: 5000 })
  const kept = within.usable.map(sample => sample.height)
  const strays = within.within.filter(sample => !within.usable.includes(sample)).map(sample => sample.height)
  return { kept, strays }
}

const at = (value: number): number => FROM + ((TO - FROM) * (value - AXIS.low)) / (AXIS.high - AXIS.low)
const binOf = (value: number): number => Math.floor((value - AXIS.low) / AXIS.bin + 1e-9)

/**
 * How many of `values` fall in each bin.
 */
function counts(values: readonly number[]): number[] {
  const held = Array.from<number>({ length: BINS }).fill(0)
  for (const value of values) {
    const bin = binOf(value)
    if (bin >= 0 && bin < BINS) held[bin]!++
  }
  return held
}

/**
 * The bars of the kept heights, the strays stacked on them, and the columns
 * at the axis's ends that hold the strays past it.
 */
function bars(sc: Scene, parent: Element, kept: readonly number[], strays: readonly number[]) {
  const base = counts(kept)
  const stack = counts(strays)
  const unit = TALL / Math.max(...base.map((count, bin) => count + stack[bin]!))
  const width = (TO - FROM) / BINS
  const nodes = base.flatMap((count, bin) =>
    count > 0
      ? [
          {
            bin,
            node: sc.el(
              'rect',
              {
                class: 'tk-rs-f-toronto',
                height: count * unit,
                rx: 1.5,
                width: width - 4,
                x: FROM + bin * width + 2,
                y: BASE - count * unit
              },
              parent
            )
          }
        ]
      : []
  )
  const over = sc.g({}, parent)
  stack.forEach((count, bin) => {
    if (count > 0)
      sc.el(
        'rect',
        {
          class: 'tk-rs-f-apricot',
          height: count * unit,
          rx: 1.5,
          width: width - 4,
          x: FROM + bin * width + 2,
          y: BASE - (base[bin]! + count) * unit
        },
        over
      )
  })
  const column = (x: number, count: number, out: boolean): void => {
    const top = BASE - count * unit
    sc.el('rect', { class: 'tk-rs-f-apricot', height: count * unit, rx: 2, width: 12, x, y: top }, over)
    pen(
      sc,
      out ? `M${x + 1} ${fx(top - 26)}l8 8-8 8` : `M${x + 11} ${fx(top - 26)}l-8 8 8 8`,
      'tk-rs-apricot-s',
      over
    ).setAttribute('stroke-width', '3')
  }
  column(FROM - 24, strays.filter(height => height < AXIS.low).length, false)
  column(TO + 12, strays.filter(height => height >= AXIS.high).length, true)
  return { nodes, over }
}

/**
 * The histogram's parts, and the position its median line's head stands at,
 * where the h leaves from.
 */
function parts(sc: Scene, tape: Element) {
  const { kept, strays } = heights()
  const middle = at(median(kept))
  const group = sc.g({})
  tape.append(group)
  sc.text(LEFT, HEAD, 'ONE PASS', 'tk-label-ink', {}, group)
  const named = sc.g({}, group)
  sc.text(middle, HEAD + 92, 'MEDIAN', 'tk-label-ink tk-mid', {}, named)
  const meant = sc.g({}, group)
  sc.text(0, HEAD + 180, 'MEAN', 'tk-label tk-mid', {}, meant)
  const { nodes, over } = bars(sc, group, kept, strays)
  const axis = pen(sc, `M${FROM} ${BASE}H${TO}`, 'tk-rs-ink-s', group)
  const line = pen(sc, `M${fx(middle)} ${BASE + 6}V${HEAD + 106}`, 'tk-rs-ink-s', group)
  line.setAttribute('stroke-width', '4')
  const meanLine = sc.el('path', { class: 'tk-rs-mean', d: `M0 ${BASE + 6}V${HEAD + 194}` }, group)
  const pull = pen(sc, '', 'tk-rs-quiet-s', group)
  return {
    axis,
    bars: nodes,
    drag: mean([...kept, ...strays]) ?? 0,
    group,
    line,
    meanLine,
    meant,
    middle,
    named,
    over,
    pull,
    pulled: mean(kept) ?? 0
  }
}

/**
 * The histogram at `now`: the bars rising, the median named, the strays
 * stacking, and the mean sliding toward them with the arrow that pulls it.
 */
function paintParts(part: ReturnType<typeof parts>, now: number): void {
  const arrive = SAID.median
  show(part.group, run(now, arrive - 0.7, 0.3) * (1 - run(now, SAID.ellipsoid - 1.3, 0.45)))
  drawn(part.axis, run(now, arrive - 0.8, 0.6))
  part.bars.forEach(({ node }, index) =>
    scaled(node, 1, run(now, arrive - 0.5 + 0.018 * index, 0.6, EASE.out), 0, BASE)
  )
  const entered = run(now, arrive, 0.5)
  rise(part.named, entered, 8)
  show(part.named, Math.min(1, 2 * entered) * (1 - run(now, SAID.ellipsoid - 1.55, 0.25)))
  drawn(part.line, run(now, arrive + 0.1, 0.5))
  part.line.setAttribute(
    'stroke-width',
    (4 + 5 * Math.sin(Math.PI * run(now, SAID.stray + 0.4, 0.7, v => v))).toFixed(1)
  )
  const strayed = run(now, SAID.stray - 0.1, 0.5)
  part.over.setAttribute('opacity', strayed.toFixed(2))
  part.over.setAttribute('transform', `translate(0 ${fx(-30 * (1 - strayed))})`)
  const shown = run(now, SAID.mean - 0.3, 0.3)
  show(part.meant, shown)
  show(part.meanLine, shown)
  const slid = at(part.pulled + (part.drag - part.pulled) * run(now, SAID.mean, 0.9, EASE.inOut))
  part.meanLine.setAttribute('transform', `translate(${fx(slid)} 0)`)
  part.meant.setAttribute('transform', `translate(${fx(slid)} 0)`)
  const reach = part.middle + 6
  part.pull.setAttribute(
    'd',
    slid - part.middle > 14 ? `M${fx(reach)} ${HEAD + 112}H${fx(slid - 4)}m-9 -7l9 7-9 7` : ''
  )
  part.pull.setAttribute('opacity', part.pull.getAttribute('d') ? '1' : '0')
  part.pull.setAttribute('stroke-dasharray', '1')
  part.pull.setAttribute('stroke-dashoffset', '0')
}

/**
 * The histogram on the tape, and the position its median line's head stands
 * at, where the h leaves from.
 */
export function spread(sc: Scene, tape: Element) {
  const part = parts(sc, tape)
  return {
    head: [part.middle, HEAD + 106] as const,
    paint: (now: number): void => paintParts(part, now)
  }
}
