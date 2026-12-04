import * as svg from '@tidemark/kit/drawing'

import { type Mark, of }          from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { Live }                   from '../../../../docs/.vitepress/lib/shared/front/cycle/live.ts'
import type { Stripped }          from '../../../../docs/.vitepress/lib/shared/front/cycle/marks.ts'
import { Ruler }                  from '../../../../docs/.vitepress/lib/shared/front/cycle/ruler.ts'
import { stars }                  from '../../../../docs/.vitepress/lib/shared/front/cycle/sky.ts'
import { Stood }                  from '../../../../docs/.vitepress/lib/shared/front/cycle/stood.ts'
import { NETWORK, WAYS, flownAt } from './cycle.ts'

/**
 * The marks of a strip as one drawing, as the card sets them out on the page.
 */
export const drawnStrip = ({ dots, feather, height, rail, reach }: Stripped): string =>
  svg.el('svg', { height }, [
    feather,
    rail ? svg.el('line', rail) : '',
    reach ? svg.el('line', reach) : '',
    ...dots.map(dot => svg.el('circle', dot))
  ])

/**
 * The marks of the card's ticks as one drawing, as the card sets them out.
 */
export const drawnTicks = (marks: readonly svg.Attributes[]): string =>
  svg.el('svg', {}, marks.map(mark => svg.el('line', mark)))

/**
 * The sky of a card clear of any words as one drawing, its stars beside the parts
 * of a flare, as the page sets them out.
 */
export const drawnSky = (): string => svg.el('svg', { class: of('cycle-sky') }, [
  ...stars([400, 400], []).map(star => svg.el('circle', star)),
  svg.el('g', { class: of('cycle-flare') }, ['cycle-flare-core', 'cycle-flare-spike', 'cycle-flare-thread'].map(part => svg.el('g', { class: of(part as Mark) })))
])

/**
 * The lines running the moment the fullest pass each way flies, as one drawing.
 */
export const drawnTraces = (): string => svg.el('svg', {}, WAYS.flatMap(([, flight]) =>
  new Live(flownAt(flight.day + 0.2)).traces(new Ruler(NETWORK, NETWORK.plate.width), new Stood([640, 500], 1, [0, 0], [0, 400]))
    .map(line => svg.el('path', { class: line.class!, d: line.d! }))))
