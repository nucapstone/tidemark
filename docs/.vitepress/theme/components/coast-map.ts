import { type Ref, Teleport, type VNode, defineComponent, h, ref } from 'vue'

import * as coast               from '../../lib/shared/coast.ts'
import * as gauges              from '../../lib/shared/stations.ts'
import { type Seat, placement } from '../../lib/shared/seating.ts'
import { of }                   from '../../lib/shared/paint.ts'

/**
 * How the catalog spells each word it spells with capitals of its own, which
 * is what lets a value the ERDDAP publishes in lower case take the form the
 * catalog already uses for it rather than one written down by hand.
 */
const SPELLED: ReadonlyMap<string, string> = new Map(
  gauges.STATIONS.map(station => [station.operator.toLowerCase(), station.operator])
)

/** A value the catalog spells in lower case, written the way the catalog writes it. */
const written = (value: string): string =>
  SPELLED.get(value.toLowerCase())
  ?? (value === value.toLowerCase() ? value[0]!.toUpperCase() + value.slice(1) : value)

/** What a place carries for one fact, stated once where the gauges standing there agree. */
const listed = (values: readonly (string | null)[]): string | null =>
  [...new Set(values.filter(one => one !== null).map(written))].join(', ') || null

/** Every fact a card states about a place, each read across the gauges standing there. */
const FACTS: readonly { of: (site: readonly gauges.Station[]) => string | null, said: string }[] = [
  { of: site => listed(site.map(one => one.operator)), said: 'Operator' },
  { of: site => listed(site.map(one => one.vendor)), said: 'Vendor' },
  { of: site => listed(site.map(one => one.sensor)), said: 'Sensor' },
  { of: site => listed(site.map(one => one.datum)), said: 'Datum' },
  { of: site => listed(site.map(one => one.retired)), said: 'Retired' }
]

/** Every gauge the catalog carries, gathered into the places they stand. */
const SITES = gauges.sites()

/**
 * What the chart says under itself before a reader points at a gauge, which
 * names the places as well as the gauges wherever a place holds more than one.
 */
const resting = (): string => SITES.length === gauges.STATIONS.length
  ? `${gauges.STATIONS.length} gauges along the Maine coast`
  : `${gauges.STATIONS.length} gauges at ${SITES.length} places along the Maine coast`

/** How far a pointer may stray from a pin before the card it opened closes. */
const SHUT = 200

/** The mark the pin whose card is open carries, which the theme holds at a reached pin's size. */
export const OPEN = 'data-open'

/** The pin a pointer fell inside, which carries the gauge it stands for. */
const pinned = (from: EventTarget | null): HTMLElement | null =>
  ((from as HTMLElement | null)?.closest?.('[data-station]') as HTMLElement | null) ?? null

/** Every gauge the catalog lists where this one stands, which is usually just itself. */
const gathered = (station: gauges.Station): readonly gauges.Station[] =>
  SITES.find(site => site.some(one => one.station === station.station))!

/**
 * One place as a card states it, which is every fact the catalog publishes
 * about the gauges standing there. Two sensors on one pier share every fact
 * but the sensor each one reads, so the card states the rest once.
 */
const entry = (site: readonly gauges.Station[]): VNode => h('div', { class: 'tm-station-one' }, [
  h('span', { class: 'tm-station-name' }, site[0]!.name),
  h('span', { class: 'tm-station-where' }, [h('span', { class: 'tm-station-coords' }, degrees(site[0]!))]),
  h('dl', { class: 'tm-station-facts' }, FACTS.flatMap(fact => {
    const held = fact.of(site)
    return held ? [h('dt', {}, fact.said), h('dd', {}, held)] : []
  }))
])

/**
 * The card itself, which names the place a reader reached and the sentence its
 * vertical reference stands on.
 */
const card = (
  site  : readonly gauges.Station[],
  seat  : Seat,
  panel : Ref<HTMLElement | undefined>
): VNode => h('div', {
  class : ['tm-station', site[0]!.anchor ? 'tm-station-anchor' : 'tm-station-target'],
  ref   : panel,
  style : { left: `${seat.left}px`, top: `${seat.top}px` }
}, [
  entry(site),
  h('p', { class: 'tm-station-says' }, standing(site[0]!))
])

const degrees = (station: gauges.Station): string =>
  `${Math.abs(station.latitude).toFixed(4)}° N, ${Math.abs(station.longitude).toFixed(4)}° W`

/** What the catalog says about this gauge's own vertical reference. */
const standing = (station: gauges.Station): string => gauges.STANDING[station.anchor ? 'anchor' : 'target']

/**
 * The key in the chart's lower corner. Reaching for a mark fills its panel with
 * that mark's own water, and the sentence is uncovered by the level rising to
 * it, so the color a reader sees in the corner is the color on the coast.
 */
const key = (): VNode => h('div', { class: 'tm-chart-key' }, gauges.KEY.map(mark => h('div', {
  class    : `tm-chart-key-row ${of(mark.mark === 'target' ? 'target' : 'anchor')}`,
  tabindex : 0
}, [
  h('span', { class: 'tm-chart-key-mark', innerHTML: coast.keyMark(mark.mark) }),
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
 */
const pointing = (
  shown : Ref<gauges.Station[]>,
  seat  : Ref<Seat>,
  panel : Ref<HTMLElement | undefined>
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
      const station = gauges.STATIONS.find(one => one.station === at.dataset.station)
      if (!station) return
      over?.removeAttribute(OPEN)
      over = at
      at.setAttribute(OPEN, '')
      shown.value = [...gathered(station)]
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
    const shown            = ref<gauges.Station[]>([])
    const panel            = ref<HTMLElement>()
    const seat             = ref<Seat>({ above: false, left: 0, top: 0 })
    const { leave, reach } = pointing(shown, seat, panel)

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
      h('p', { class: 'tm-coast-rest' }, shown.value.length > 0 ? '' : resting())
    ])
  }
})
