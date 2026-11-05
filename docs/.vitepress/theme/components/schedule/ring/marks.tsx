import * as svg       from '@tidemark/kit/drawing'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import * as coast              from '../../../../lib/shared/gauges/map/coast.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'
import * as picked             from './picked.tsx'
import * as pointing           from './pointing.tsx'
import { type View, mapped }   from './view.ts'

/**
 * What the plate shows at a moment, meaning the place picked, if any, the place
 * under the pointer on the map, and the place the menu previews.
 */
export interface Shown {
  held?      : picked.Held
  hovered?   : string
  previewed? : string
}

/**
 * The parts the plate sets over the coast. Every place's pin fades out as the
 * map zooms in on a picked place, and around it a dot stands for every place,
 * a little ink over the page's ground, growing under the pointer and hidden
 * beneath the picked place's own pin, the dots fading in once the place is
 * picked and out quickly as it closes.
 */
const PARTS = tv({
  slots: {
    dot  : 'stroke-page stroke-1 motion-safe:transition-all motion-safe:duration-hover',
    dots : 'motion-safe:animate-rises',
    pins : 'motion-safe:transition-opacity motion-safe:duration-fade'
  },

  variants: {
    leaving : { true: { dots: 'opacity-0 motion-safe:transition-opacity motion-safe:duration-fade motion-safe:ease-in' } },
    near    : { false: { dot: 'veil-ink/55' }, true: { dot: 'veil-ink/90 r-5' } },
    picked  : { true: { dot: 'opacity-0' } },
    zoomed  : { true: { pins: 'opacity-0' } }
  }
})

/**
 * Each place's pin as the gauge map draws it, about the origin.
 */
const PINS = new Map(schedule.PLACES.map(place => [place.station, coast.markAt(place.kind, [0, 0])]))

/**
 * A place's dot at its place in `view`, which grows under the pointer and
 * stands hidden beneath the pin of the place picked.
 */
function dot(held: picked.Held, place: schedule.Place, view: View, hovered?: string, spec: Ring = SCHEDULE.ring): VNode {
  const [x, y] = mapped(view, pointing.AT.get(place.station)!)
  const near   = place.station === hovered
  return (
    <circle
      class={PARTS({ near, picked: place === held.picked }).dot()}
      cx={svg.fmt(x)}
      cy={svg.fmt(y)}
      data-near={svg.flag(near)}
      data-picked={svg.flag(place === held.picked)}
      data-station={place.station}
      r={spec.dot}
    />
  )
}

/**
 * The places the pointer and the menu reach, each beside how it was reached,
 * which sets a hover apart from a preview, leaving out the place already
 * picked.
 */
const reached = ({ held, hovered, previewed }: Shown): [pointing.Reached, string][] =>
  ([['ghost', previewed], ['hover', hovered]] as const).flatMap(([how, station]) =>
    station === undefined || station === held?.picked.station ? [] : [[how, station] as [pointing.Reached, string]])

/**
 * A card naming each place the pointer or the menu reaches, beside its passes
 * per cycle over the whole network, and around a picked place a card naming
 * how far the track of a pass pointed at runs from it.
 */
export const cards = (shown: Shown, view: View): (VNode | null)[] => [
  ...reached(shown).map(([how, station]) =>
    pointing.nameTag(how, station, view, shown.held ? undefined : schedule.passesPerCycle(schedule.placeOf(station)))),
  shown.held ? picked.distance(shown.held, view) : null
]

/**
 * What the plate sets over the coast at its own size, each at its place in
 * `view`, meaning every place's pin over the whole network, and around a
 * picked place a dot for every place, the feet of the tracks near it, the line
 * reaching the track a reader points at, its pin, and the span its ring
 * covers. Over either it rings a place the pointer or the menu reaches.
 */
export function marks(shown: Shown, view: View): (VNode | null)[] {
  const { held, hovered } = shown
  const parts             = PARTS({ leaving: held?.leaving, zoomed: held !== undefined })
  return [
    <g class={parts.pins()}>
      {schedule.PLACES.map(place => (
        <g
          innerHTML={PINS.get(place.station)}
          key={place.station}
          transform={`translate(${svg.xy(mapped(view, pointing.AT.get(place.station)!))})`}
        />
      ))}
    </g>,
    ...held
      ? [
        <g class={parts.dots()}>{schedule.PLACES.map(place => dot(held, place, view, hovered))}</g>,
        ...picked.feet(held, view),
        picked.reach(held, view),
        picked.pinned(held, view),
        picked.span(held, view)
      ]
      : [],
    ...reached(shown).map(([how, station]) => pointing.halo(how, station, view, held !== undefined))
  ]
}

