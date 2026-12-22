/**
 * Slide 1, the opening, as a nautical chart: a double neatline round the
 * frame, a banner across its top holding the title and the team, and under it
 * the coast with its gauges, where pass 313 flies over them on the question as
 * the banner floats up into a strip. Every part is drawn from the milliseconds
 * the slide's recording has reached.
 */
import type { Scene, Slide } from '../../beats/scene.ts'
import { opacityOf } from '../../stage/svg.ts'
import { banner } from './opening-banner.ts'
import { chart } from './opening-chart.ts'
import { glide, since } from './opening-motion.ts'
import { type Paint, inked } from './opening-parts.ts'
import { credit, quote } from './opening-quote.ts'
import { RECORDING } from './opening-said.ts'
import { clock } from './timeline.ts'

/**
 * The frame's outer rule and the inner one inside it.
 */
const RULES = [
  { cls: 'tk-neat-outer', inset: 0 },
  { cls: 'tk-neat-inner', inset: 12 }
] as const

const frameD = (inset: number): string => `M${24 + inset} ${24 + inset}H${1576 - inset}V${876 - inset}H${24 + inset}Z`

/**
 * The neatlines, inked as the slide opens, and the scale ladder between them.
 */
function neatlines(sc: Scene): Paint {
  const rules = RULES.map(({ cls, inset }) => inked(sc.el('path', { class: `tk-neat ${cls}`, d: frameD(inset) })))
  const corners = [
    [30, 30],
    [1570, 30],
    [1570, 870],
    [30, 870]
  ] as const
  const ladder = sc.g()
  sc.el(
    'path',
    {
      class: 'tk-ladder',
      d: corners
        .map(([x, y], index) => {
          const [nx, ny] = corners[(index + 1) % corners.length]!
          return `M${x} ${y}L${nx} ${ny}`
        })
        .join('')
    },
    ladder
  )
  for (const [x, y] of corners)
    sc.el('rect', { class: 'tk-ladder-corner', height: 12, width: 12, x: x - 6, y: y - 6 }, ladder)
  return ms => {
    const share = glide(since(ms, 0, 1400))
    for (const rule of rules) rule(share)
    ladder.style.opacity = opacityOf(glide(since(ms, 300, 900)))
  }
}

/**
 * Slide 1, the opening, in its three beats: the title and the team, the
 * partner and the gauges, and the question with the pass over the coast.
 */
export const OPENING: Slide = {
  beats: ['The team', 'The partner', 'The question'],
  cls: 'tk-chart-opening',
  name: 'Opening',

  draw(sc) {
    const parts = [chart(sc), quote(sc), credit(sc), banner(sc), neatlines(sc)]
    const now = clock(RECORDING)
    let drawn = -1
    sc.tick(s => {
      const ms = Math.max(0, now(s) * 1000)
      if (ms === drawn) return
      drawn = ms
      for (const paint of parts) paint(ms)
    })
  }
}
