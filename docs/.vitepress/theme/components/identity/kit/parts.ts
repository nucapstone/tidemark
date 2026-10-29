import * as svg                                                     from '@tidemark/kit/drawing'
import { tv }                                                       from 'tailwind-variants/lite'
import { type Component, type InjectionKey, type VNode, h, inject } from 'vue'

import { of }        from '../../../../lib/shared/drawing/paint.ts'
import { CHART }     from '../../../../lib/shared/drawing/schemas.ts'
import * as coast    from '../../../../lib/shared/gauges/map/coast.ts'
import * as gauges   from '../../../../lib/shared/gauges/map/stations.ts'
import * as palette  from '../../../../lib/shared/identity/palette.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'

/**
 * What one entry of the kit sets out: the scene the walk stands on while it
 * walks the entry, and each example its declarations name, under the piece's
 * key and the example's own name.
 */
export interface Scened {
  examples : Readonly<Record<string, Readonly<Record<string, Component>>>>
  scene    : Component
}

/**
 * Whether the walk lifts a piece of a scene, as it does the piece a reader
 * points at.
 */
export const MARKING: InjectionKey<(key: string) => boolean> = Symbol('marking')

/**
 * The parts every scene and every example shares: a scene's grid of two
 * columns, which falls into one where the stage runs narrow, a plate of the
 * coast, and the words, figures, wells, swatches, tiles, and buttons the
 * pieces are set out with.
 */
export const PARTS = tv({
  slots: {
    caps    : 'tm-caps text-quiet',
    drawing : 'tr block h-auto w-full',
    figure  : 'rounded-6 bg-raised px-10 py-6 text-20 tabular-nums',
    full    : 'col-span-2 @max-460:col-span-1',
    head    : 'flex items-baseline justify-between gap-10',
    plate   : 'relative overflow-hidden rounded-8',
    row     : 'flex flex-wrap items-center gap-8',
    said    : 'm-0 rounded-6 bg-raised px-12 py-8 text-15/1.55',
    scene   : 'grid grid-cols-2 gap-x-24 gap-y-20 @max-460:grid-cols-1',
    swatch  : 'block size-20 rounded-10',
    turn    : 'tm-button justify-self-start',
    well    : 'grid min-w-0 content-start gap-10',

    tile: [
      'flex cursor-pointer items-center justify-center rounded-6 px-10 py-6 text-15 ring-1 ring-rule hover:ring-link',
      'on:bg-elevated on:ring-2 on:ring-link',
      'data-focus-visible:focus-ring'
    ]
  }
})()

/**
 * The element one piece of a scene stands in, lifted by a ring while a reader
 * points at it.
 */
const PART = tv({
  base     : 'relative grid min-w-0 content-start gap-10',
  variants : { reached: { false: '', true: 'rounded-6 ring-1 ring-link' } }
})

/**
 * The element one piece of a scene stands in, named for the piece and marked
 * as the walk marks it, across both columns where `area` says so.
 */
export function useParts() {
  const marking = inject(MARKING, () => false)
  return (key: string, children: VNode | null | readonly (VNode | null)[], area = ''): VNode =>
    h('div', { 'class': [PART({ reached: marking(key) }), area], 'data-piece': key }, [children].flat())
}

/**
 * The plate the scenes draw the coast on, laid out through the projection the
 * gauge map uses, each place a gauge stands carrying its pin, drawn once at
 * about two thirds of the map's size.
 */
const PLATE         = { height: 232, margin: 14, width: 340 }
const MAPPED        = coast.mapping(gauges.STATIONS, PLATE)
const SMALL         = { ...CHART, pin: { ...CHART.pin, mark: 3, reach: 9, seat: 5 } }
export const PLACED = gauges.sites().map((site) => {
  const kind = coast.kindOf(site)
  return { kind, mark: coast.markAt(kind, MAPPED.place(site[0]!), SMALL), site }
})

export type Placed = (typeof PLACED)[number]

/**
 * Every gauge's pin on the plate together, since the ring alone moves.
 */
const PINS = PLACED.map(one => one.mark).join('')

const SHORE = MAPPED.trace(coast.SHORE)

/**
 * The hues the chrome's and the motion's examples pick among and step
 * through.
 */
export const HUES = ['toronto', 'cashmere', 'celadon', 'ube'] as const

/**
 * A swatch of `hue`, for a control that picks among hues.
 */
export const swatch = (hue: palette.ColorName): VNode => h('span', { class: PARTS.swatch(), style: { background: palette.swatch(hue) } })

/**
 * A plate of the coast, the sea, the land, and the shore's pen line laid
 * beneath `marks`, the plate taking `attributes`, such as what it is named.
 */
export const plated = (attributes: Readonly<Record<string, unknown>>, marks: readonly VNode[]): VNode =>
  h('svg', { ...attributes, class: PARTS.drawing(), viewBox: `0 0 ${PLATE.width} ${PLATE.height}` }, [
    h('rect', { class: 'tm-coast-sea', height: PLATE.height, width: PLATE.width }),
    h('path', { 'class': 'tm-coast-land', 'd': SHORE, 'fill-rule': 'evenodd' }),
    h('path', { class: of('ground'), d: SHORE }),
    ...marks
  ])

/**
 * A button that steps a piece's example on to its next state.
 */
export const stepping = (said: string, next: () => void): VNode =>
  h('button', { class: PARTS.turn(), onClick: next, type: 'button' }, said)

/**
 * The coast with every gauge on it and a ring of `radius` kilometers around
 * `station`, drawn in `stroke`.
 */
export function ringed(station: gauges.Station, radius: number, stroke: string): VNode {
  const at   = MAPPED.place(station)
  const edge = MAPPED.place({ latitude: station.latitude + radius * 1000 / schedule.RADIUS / svg.DEGREE, longitude: station.longitude })
  return plated({ 'aria-label': `The Maine coast with every gauge, ringed ${radius} kilometers around ${station.name}`, 'role': 'img' }, [
    h('circle', { class: of('ring'), cx: svg.fmt(at[0]), cy: svg.fmt(at[1]), r: svg.fmt(Math.abs(edge[1] - at[1])), style: { stroke } }),
    h('g', { innerHTML: PINS })
  ])
}
