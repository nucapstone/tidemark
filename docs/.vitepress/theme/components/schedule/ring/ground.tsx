import * as svg       from '@tidemark/kit/drawing'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import { of }        from '../../../../lib/shared/drawing/paint.ts'
import * as network  from '../../../../lib/shared/schedule/network.ts'
import { PLATE }     from '../../../../lib/shared/schedule/ring.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'
import * as picked   from './picked.tsx'

/**
 * The parts of the coast the plate draws. The half swaths fade out as the map
 * zooms in on a picked place and every pass's track fades in, faint, keeping
 * its width inside the zoom.
 */
const PARTS = tv({
  slots: {
    faint : 'fill-none stroked-ink/16 stroke-0.75 unscaled motion-safe:transition-opacity motion-safe:duration-fade',
    fade  : 'motion-safe:transition-opacity motion-safe:duration-fade'
  },

  variants: {
    zoomed: { false: { faint: 'opacity-0' }, true: { fade: 'opacity-0' } }
  }
})

/**
 * Every pass's ground track, faint, as one path.
 */
const FAINT  = [...PLATE.tracks.values()].map(track => svg.trail(track)).join(' ')
/**
 * The half swaths of every pass that covers a gauge.
 */
const HALVES = network.halves()
/**
 * The sea across the whole of the coast the plate draws.
 */
const SEA    = Object.fromEntries(['x', 'y', 'width', 'height'].map((name, at) => [name, svg.fmt(PLATE.ground[at]!)]))

/**
 * The filter that steps the water under the half swaths.
 */
export const STEPPED = network.stepsFilter()

/**
 * What the plate is read out as, the whole network or the ring around the
 * place picked.
 */
export const said = (held?: picked.Held): string =>
  held ? `The Maine coast, with the ring ${schedule.SPAN} around ${held.picked.name}` : network.NETWORK_SAID

/**
 * What the plate draws as the coast, scaled with the view, meaning the sea,
 * the half swaths of the whole network, the land, every pass's track faint,
 * and around a picked place its ring and the tracks of the passes near it.
 */
export const ground = (held: picked.Held | undefined, names: picked.Named): VNode[] => {
  const parts = PARTS({ zoomed: held !== undefined })
  return [
    <rect {...SEA} class={of('coast-sea')} />,
    <g class={parts.fade()} data-halves='' innerHTML={HALVES} />,
    <path class={of('coast-land')} d={PLATE.shore} fill-rule='evenodd' />,
    <path class={parts.faint()} d={FAINT} />,
    ...held ? [picked.ring(names.hatch, held), ...picked.lit(held, names.inside)] : []
  ]
}

