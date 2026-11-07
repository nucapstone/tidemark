import * as svg from '@tidemark/kit/drawing'

import { Backdrop }      from '../../../lib/shared/front/cycle/backdrop.ts'
import { Live }          from '../../../lib/shared/front/cycle/live.ts'
import type { Stripped } from '../../../lib/shared/front/cycle/marks.ts'
import { Ruler }         from '../../../lib/shared/front/cycle/ruler.ts'
import { Stood }         from '../../../lib/shared/front/cycle/stood.ts'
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
 * What lies beneath the card as one drawing, as the card sets it out on the page.
 */
export function drawnUnder(backdrop: Backdrop, id: string): string {
  const { box, defined, halves, sea } = Backdrop.standing(id)
  return svg.el('svg', {}, [
    sea,
    svg.el('svg', box, [svg.el('g', {}, [defined, ...backdrop.shone().map(shone => svg.el('g', shone, [halves]))])])
  ])
}

/**
 * The lines running the moment the fullest pass each way flies, as one drawing.
 */
export const drawnTraces = (): string => svg.el('svg', {}, WAYS.flatMap(([, flight]) =>
  new Live(flownAt(flight.day + 0.2)).traces(new Ruler(NETWORK, NETWORK.plate.width), new Stood([640, 500], 1, [0, 0], [0, 400]))
    .map(line => svg.el('path', { class: line.class!, d: line.d! }))))
