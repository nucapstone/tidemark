import * as svg       from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { centimeters }    from '../../../lib/shared/common/lengths.ts'
import * as gauges        from '../../../lib/shared/findings/gauges.ts'
import * as found         from '../../../lib/shared/findings/traces.ts'
import { passOf }         from '../../shared/picks.ts'
import * as drawn         from './figure.tsx'
import { HUES, type Hue } from './marks.tsx'
import { steppingOf }     from './page.ts'

/**
 * How far either side of zero the timeline draws a pass's lean before
 * holding it at its edge, in centimeters.
 */
const LEANING = 15

/**
 * The key of every pass of three gauges or more, oldest first.
 */
const KEYS: readonly string[] = gauges.LEANS.map(each => each.crossing.key)

/**
 * Picks the hue of a lean, Apricot above the usual and Toronto below it.
 */
export const hueOf = (value: number): Hue => value >= 0 ? 'apricot' : 'toronto'

/**
 * Draws every pass of three gauges or more along time, each a stem from zero
 * to the median of how far its gauges sit from their usual, which a press
 * picks for every figure, the pass shown in the ink with its day over it.
 */
export function timelineOf(crossing: found.Crossing, width: number): VNode {
  const tall   = 96
  const [left, right, top, bottom] = [10, width - 10, 22, tall - 18]
  const times  = gauges.LEANS.map(each => Date.parse(each.crossing.time))
  const [first, last] = [times[0]!, times.at(-1)!]
  const x      = drawn.alongTime(first, last, left, right)
  const y      = (value: number): number =>
    svg.lerp(bottom, top, (svg.clamp(value, -LEANING, LEANING) + LEANING) / (2 * LEANING))
  const picked = gauges.LEANS.findIndex(each => each.crossing === crossing)
  const there  = x(times[Math.max(0, picked)]!)
  const anchor = there < 70 ? 'start' : there > width - 70 ? 'end' : 'middle'
  const dated  = svg.fmt(svg.clamp(there, left, right))
  const years  = [...new Set(gauges.LEANS.map(each => each.crossing.time.slice(0, 4)))]
  return (
    <svg {...steppingOf(KEYS, crossing.key)}
      aria-label={
          'Every pass of three gauges or more along time, by how its gauges lean. '
        + 'Press one, or use the arrow keys to step along time'
      }
      class='block h-auto w-full select-none' role='group' viewBox={`0 0 ${width} ${tall}`}>
      <path class='pen-celadon-shown stroke-1' d={svg.level(y(0), left, right)} />
      {gauges.LEANS.map(({ crossing: one, lean }, index) => {
        const along = x(times[index]!)
        const said  = `${found.dayOf(one)}, cycle ${one.cycle}, pass ${one.pass}, `
                    + `its gauges ${centimeters(lean, { signed: true })} from their usual`
        return (
          <g {...passOf(one.key, said, crossing.key)}>
            <rect class='fill-transparent' height={svg.fmt(Math.abs(y(lean) - y(0)) + 6)} width={6}
              x={svg.fmt(along - 3)} y={svg.fmt(Math.min(y(0), y(lean)) - 3)} />
            <path class={[HUES[hueOf(lean)].line, 'stroke-2', index === picked ? 'opacity-0' : 'opacity-70']}
              d={svg.plumb(along, y(0), y(lean))} data-part='stem' />
          </g>
        )
      })}
      <g class={drawn.MOVE} style={{ transform: drawn.at(there, 0) }}>
        <path class='pen-ink stroke-1' d={svg.plumb(0, top - 4, bottom + 2)} />
        <circle class='fill-ink' cy={svg.fmt(y(gauges.LEANS[picked]?.lean ?? 0))} r={4} />
      </g>
      <text class='caps fill-ink tabular-nums' text-anchor={anchor} x={dated} y={12}>
        {found.dayOf(crossing)}
      </text>
      {years.map(year => {
        const from = svg.fmt(Math.max(left, x(Date.parse(year)) + 3))
        return <text class='fill-quiet font-numerals text-11' x={from} y={tall - 2}>{year}</text>
      })}
    </svg>
  )
}
