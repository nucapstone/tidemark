import { type Ref, Teleport, type VNode, defineComponent, h, ref } from 'vue'

import * as coast               from '../../lib/shared/coast.ts'
import { type Seat, placement } from '../../lib/shared/seating.ts'
import { of }                   from '../../lib/shared/paint.ts'

/** Every fact the catalog holds about one gauge, in the order a card states them. */
const FACTS: readonly { of: (station: coast.Station) => string | null, said: string }[] = [
  { of: station => station.operator, said: 'Operator' },
  { of: station => station.station, said: 'Dataset' },
  { of: station => station.vendor, said: 'Maker' },
  { of: station => station.datum, said: 'Datum' },
  { of: station => station.retired, said: 'Retired' }
]

/** How far a pointer may stray from a pin before the card it opened closes. */
const SHUT = 200

/** The mark the pin whose card is open carries, which the theme holds at a reached pin's size. */
export const OPEN = 'data-open'

/**
 * How near two gauges must be, in the plate's own units, for one pin to stand
 * for both. Three pairs in the catalog are this close, and the two at Machias
 * share a pier, so a card names every gauge at the place rather than hiding
 * whichever one happens to be drawn underneath.
 */
const TOGETHER = 5

/** The pin a pointer fell inside, which carries the gauge it stands for. */
const pinned = (from: EventTarget | null): HTMLElement | null =>
  ((from as HTMLElement | null)?.closest?.('[data-station]') as HTMLElement | null) ?? null

/** Every gauge standing where this one stands, which is usually just itself. */
const gathered = (station: coast.Station, place: (one: coast.Station) => readonly number[]): coast.Station[] => {
  const [x, y] = place(station) as [number, number]
  return coast.STATIONS.filter(other => {
    const [otherX, otherY] = place(other) as [number, number]
    return Math.hypot(x - otherX, y - otherY) <= TOGETHER
  })
}

/** One gauge as a card states it, which is every fact the catalog publishes about it. */
const entry = (station: coast.Station): VNode => h('div', { class: 'tm-station-one' }, [
  h('span', { class: 'tm-station-name' }, station.name),
  h('span', { class: 'tm-station-where' }, [h('span', { class: 'tm-station-coords' }, degrees(station))]),
  h('dl', { class: 'tm-station-facts' }, FACTS.flatMap(fact => {
    const held = fact.of(station)
    return held ? [h('dt', {}, fact.said), h('dd', {}, held)] : []
  }))
])

/**
 * The card itself, which names every gauge standing at the place it opened on.
 * The sentence about a vertical reference is stated once for each way the
 * gauges at that place stand, so a pair that stands the same way reads it once.
 */
const card = (
  here  : readonly coast.Station[],
  seat  : Seat,
  panel : Ref<HTMLElement | undefined>
): VNode => h('div', {
  class : [
    'tm-station',
    here.length > 1 ? 'tm-station-pair' : 'tm-station-lone',
    here[0]!.anchor ? 'tm-station-anchor' : 'tm-station-target'
  ],
  ref   : panel,
  style : { left: `${seat.left}px`, top: `${seat.top}px` }
}, [
  here.length > 1
    ? h('span', { class: 'tm-station-both' }, `${here.length} gauges at this place`)
    : null,
  h('div', { class: 'tm-station-gauges' }, here.map(entry)),
  ...[...new Set(here.map(standing))].map(says => h('p', { class: 'tm-station-says' }, says))
])

const degrees = (station: coast.Station): string =>
  `${Math.abs(station.latitude).toFixed(4)}° N, ${Math.abs(station.longitude).toFixed(4)}° W`

/** What the catalog says about this gauge's own vertical reference. */
const standing = (station: coast.Station): string => coast.STANDING[station.anchor ? 'anchor' : 'target']

/**
 * The key in the chart's lower corner. Reaching for a mark fills its panel with
 * that mark's own water, and the sentence is uncovered by the level rising to
 * it, so the color a reader sees in the corner is the color on the coast.
 */
const key = (): VNode => h('div', { class: 'tm-chart-key' }, coast.KEY.map(mark => h('div', {
  class    : `tm-chart-key-row ${of(mark.anchor ? 'anchor' : 'target')}`,
  tabindex : 0
}, [
  h('span', { class: 'tm-chart-key-mark', innerHTML: coast.keyMark(mark.anchor) }),
  h('span', { class: 'tm-chart-key-name' }, mark.name),
  h('span', { class: 'tm-chart-key-panel' }, [
    h('i', { class: 'tm-chart-key-sea' }),
    h('span', { class: 'tm-chart-key-said' }, mark.said)
  ])
])))

/**
 * The pointer and focus handling the map keeps, which opens the card for the
 * pin a reader reaches and closes it a beat after they leave, so a pointer
 * crossing the gap onto the card keeps it open. A pointer resting on one pin
 * sends a move event per frame, and the card it opened does not change, so the
 * work is done once per pin rather than once per event.
 *
 * Args:
 *   shown : The gauges the open card states, which emptying closes it.
 *   seat  : Where the card sits against the window.
 *   panel : The card itself, once the browser has drawn it.
 *   place : Where a gauge falls on the plate.
 */
const pointing = (
  shown : Ref<coast.Station[]>,
  seat  : Ref<Seat>,
  panel : Ref<HTMLElement | undefined>,
  place : (one: coast.Station) => readonly number[]
): { leave: () => void, reach: (event: PointerEvent | FocusEvent) => void } => {
  let over: HTMLElement | undefined
  let shutting: ReturnType<typeof setTimeout> | undefined

  const measure = (): void => {
    if (!over || !panel.value) return
    seat.value = placement(over.getBoundingClientRect(), panel.value.getBoundingClientRect(), {
      height : window.innerHeight,
      width  : window.innerWidth
    })
  }

  return {
    leave: (): void => {
      clearTimeout(shutting)
      shutting = setTimeout(() => {
        shown.value = []
        over?.removeAttribute(OPEN)
        over = undefined
      }, SHUT)
    },

    reach: (event: PointerEvent | FocusEvent): void => {
      const at = pinned(event.target)
      if (!at) return
      clearTimeout(shutting)
      if (at === over) return
      const station = coast.STATIONS.find(one => one.station === at.dataset.station)
      if (!station) return
      over?.removeAttribute(OPEN)
      over = at
      at.setAttribute(OPEN, '')
      shown.value = gathered(station, place)
      requestAnimationFrame(measure)
    }
  }
}

/**
 * Every gauge the catalog carries, each at its own position, with a card of
 * what the catalog holds about whichever one a reader points at. The card is
 * seated against the window by the same rule a glossary word's card follows,
 * so it stays on the screen at a pin near any edge. Nothing is stated that the
 * catalog does not publish.
 */
export const CoastMap = defineComponent({
  name : 'CoastMap',

  setup() {
    const chart            = coast.coastChart()
    const place            = coast.projection()
    const shown            = ref<coast.Station[]>([])
    const panel            = ref<HTMLElement>()
    const seat             = ref<Seat>({ above: false, left: 0, top: 0 })
    const { leave, reach } = pointing(shown, seat, panel, place)

    return () => h('div', {
      class          : 'tm-coast',
      onFocusin      : reach,
      onFocusout     : leave,
      onPointerleave : leave,
      onPointermove  : reach
    }, [
      h('div', { class: 'tm-coast-frame' }, [
        h('div', { class: 'tm-coast-plate', innerHTML: chart }),
        key()
      ]),
      shown.value.length > 0 ? h(Teleport, { to: 'body' }, [card(shown.value, seat.value, panel)]) : null,
      h('p', { class: 'tm-coast-rest' }, shown.value.length > 0
        ? ''
        : `${coast.STATIONS.length} gauges along the Maine coast`)
    ])
  }
})
