import { type Ref, Teleport, type VNode, defineComponent, h, ref } from 'vue'

import { KEY, STANDING, STATIONS, type Station, coastChart, keyMark, projection } from '../../lib/shared/coast.ts'
import { type Seat, placement }                                                   from '../../lib/shared/seating.ts'
import { of }                                                                     from '../../lib/shared/paint.ts'

/** Every fact the catalog holds about one gauge, in the order a card states them. */
const FACTS: readonly { of: (station: Station) => string | null, said: string }[] = [
  { of: station => station.operator, said: 'Operator' },
  { of: station => station.station, said: 'Dataset' },
  { of: station => station.vendor, said: 'Maker' },
  { of: station => station.datum, said: 'Datum' },
  { of: station => station.retired, said: 'Retired' }
]

/** How far a pointer may stray from a pin before the card it opened closes. */
const SHUT = 200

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
const gathered = (station: Station, place: (one: Station) => readonly number[]): Station[] => {
  const [x, y] = place(station) as [number, number]
  return STATIONS.filter(other => {
    const [otherX, otherY] = place(other) as [number, number]
    return Math.hypot(x - otherX, y - otherY) <= TOGETHER
  })
}

/** One gauge as a card states it, which is every fact the catalog publishes about it. */
const entry = (station: Station): VNode => h('div', { class: 'tm-station-one' }, [
  h('span', { class: 'tm-station-name' }, station.name),
  h('span', { class: 'tm-station-where' }, degrees(station)),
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
  here  : readonly Station[],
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

const degrees = (station: Station): string =>
  `${Math.abs(station.latitude).toFixed(4)}° N, ${Math.abs(station.longitude).toFixed(4)}° W`

/** What the catalog says about this gauge's own vertical reference. */
const standing = (station: Station): string => STANDING[station.anchor ? 'anchor' : 'target']

/**
 * The key in the chart's lower corner. Reaching for a mark fills its panel with
 * that mark's own water, and the sentence is uncovered by the level rising to
 * it, so the color a reader sees in the corner is the color on the coast.
 */
const key = (): VNode => h('div', { class: 'tm-chart-key' }, KEY.map(mark => h('div', {
  class    : `tm-chart-key-row ${of(mark.anchor ? 'anchor' : 'target')}`,
  tabindex : 0
}, [
  h('span', { class: 'tm-chart-key-mark', innerHTML: keyMark(mark.anchor) }),
  h('span', { class: 'tm-chart-key-name' }, mark.name),
  h('span', { class: 'tm-chart-key-panel' }, [
    h('i', { class: 'tm-chart-key-sea' }),
    h('span', { class: 'tm-chart-key-said' }, mark.said)
  ])
])))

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
    const chart = coastChart()
    const place = projection()
    const shown = ref<Station[]>([])
    const panel = ref<HTMLElement>()
    const seat = ref<Seat>({ above: false, left: 0, top: 0 })
    let over: HTMLElement | undefined
    let shutting: ReturnType<typeof setTimeout> | undefined

    /** Where the card fits on the screen, worked out once the browser has drawn it. */
    const measure = (): void => {
      if (!over || !panel.value) return
      seat.value = placement(over.getBoundingClientRect(), panel.value.getBoundingClientRect(), {
        height : window.innerHeight,
        width  : window.innerWidth
      })
    }

    const reach = (event: PointerEvent | FocusEvent): void => {
      const at = pinned(event.target)
      const station = STATIONS.find(one => one.station === at?.dataset.station)
      if (!at || !station) return
      clearTimeout(shutting)
      over = at
      shown.value = gathered(station, place)
      requestAnimationFrame(measure)
    }

    const leave = (): void => {
      clearTimeout(shutting)
      shutting = setTimeout(() => { shown.value = [] }, SHUT)
    }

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
        : `${STATIONS.length} gauges along the Maine coast`)
    ])
  }
})
