import { type VNode, capitalize, defineComponent, h, mergeProps, watch, withKeys, withModifiers } from 'vue'

import * as coast   from '../../lib/shared/coast.ts'
import { of }       from '../../lib/shared/paint.ts'
import * as gauges  from '../../lib/shared/stations.ts'
import { PAUSES }   from '../../lib/shared/timing.ts'
import { Card }     from '../card.ts'
import { reaching } from '../reaching.ts'

type Site = readonly gauges.Station[]

const FACTS       = ['operator', 'vendor', 'sensor', 'datum', 'retired'] as const
export const OPEN = 'data-open'
const SITES       = gauges.sites()
const SITE_OF     = new Map(SITES.flatMap(site => site.map(one => [one.station, site] as const)))
/**
 * How the catalog spells each word it spells with capitals of its own, which is
 * what lets a value the ERDDAP publishes in lower case take the form the
 * catalog already uses for it rather than one written down by hand.
 */
const SPELLED: ReadonlyMap<string, string> = new Map(
  gauges.STATIONS.map(station => [station.operator.toLowerCase(), station.operator])
)

const degrees = (station: gauges.Station): string =>
  `${Math.abs(station.latitude).toFixed(4)}° N, ${Math.abs(station.longitude).toFixed(4)}° W`

/**
 * The key in the chart's lower corner. Reaching for a mark fills its panel with
 * that mark's own water, and the sentence is uncovered by the level rising to
 * it, so the color a reader sees in the corner is the color on the coast.
 */
const key = (): VNode => h('div', { class: 'tm-chart-key' }, gauges.KEY.map(mark => h('div', {
  class    : ['tm-chart-key-row', of(gauges.toneOf(mark.mark))],
  tabindex : 0
}, [
  h('span', { class: 'tm-chart-key-mark', innerHTML: coast.keyMark(mark.mark) }),
  h('span', { class: 'tm-caps tm-chart-key-name' }, mark.name),
  h('span', { class: 'tm-chart-key-panel' }, [
    h('i', { class: 'tm-chart-key-sea' }),
    h('span', { class: 'tm-chart-key-said' }, mark.said)
  ])
])))

const listed = (values: readonly (string | null)[]): string | null =>
  [...new Set(values.filter(one => one !== null).map(written))].join(', ') || null

/**
 * What the chart says under itself before a reader points at a gauge, which
 * names the places as well as the gauges wherever a place holds more than one.
 */
const resting = (): string => SITES.length === gauges.STATIONS.length
  ? `${gauges.STATIONS.length} gauges along the Maine coast`
  : `${gauges.STATIONS.length} gauges at ${SITES.length} places along the Maine coast`

/**
 * The card for one place, which names it, states every fact the catalog
 * publishes about the gauges standing there, and closes on the sentence its
 * vertical reference stands on. Two sensors on one pier share every fact but
 * the sensor each one reads, so the card states the rest once.
 */
const stationCard = (site: Site, card: Card<Site>): VNode => {
  const [place]  = site as readonly [gauges.Station, ...gauges.Station[]]
  const standing = gauges.standingOf(place)
  return h('div', mergeProps({ class: ['tm-station', `tm-station-${standing}`] }, card.seated), [
    h('div', { class: 'tm-station-one' }, [
      h('span', { class: 'tm-station-name tm-card-band' }, place.name),
      h('span', { class: 'tm-station-where tm-card-band' }, [
        h('span', { class: 'tm-station-coords' }, degrees(place))
      ]),
      h('dl', { class: 'tm-station-facts' }, FACTS.flatMap(fact => {
        const held = listed(site.map(one => one[fact]))
        return held ? [h('dt', { class: 'tm-caps' }, capitalize(fact)), h('dd', {}, held)] : []
      }))
    ]),
    h('p', { class: 'tm-station-says tm-card-well' }, gauges.STANDING[standing])
  ])
}

const written = (value: string): string =>
  SPELLED.get(value.toLowerCase()) ?? (value === value.toLowerCase() ? capitalize(value) : value)

/**
 * Every gauge the catalog carries, each at its own position, with a card of
 * what the catalog holds about whichever one a reader points at or tabs onto.
 * The caption under the chart steps aside while a card is up and keeps its
 * room, so the page beneath never moves as the card opens.
 */
export const CoastMap = defineComponent({
  name: 'CoastMap',

  setup() {
    const card  = new Card<Site>(PAUSES.station)
    const chart = coast.coastChart()

    watch(card.mark, (now, was) => {
      was?.removeAttribute(OPEN)
      was?.removeAttribute('aria-describedby')
      now?.setAttribute(OPEN, '')
      now?.setAttribute('aria-describedby', card.id)
    })

    const reach = (event: Event): void => {
      const at = reaching(event.target, 'station')
      if (!at) return
      card.hold()
      const site = SITE_OF.get(at.dataset.station!)
      if (at === card.mark.value || !site) return
      card.open(site, at)
    }
    const shut  = withKeys(card.release, ['esc'])
    const press = withKeys(withModifiers(reach, ['prevent']), ['enter', 'space'])

    return () => h('div', {
      class          : 'tm-coast',
      onFocusin      : reach,
      onFocusout     : card.release,
      onKeydown      : [shut, press],
      onPointerleave : card.release,
      onPointermove  : reach
    }, [
      h('div', { class: 'tm-coast-frame' }, [h('div', { class: 'tm-coast-plate', innerHTML: chart }), key()]),
      card.shown(site => stationCard(site, card)),
      h('p', {
        class : 'tm-caps tm-coast-rest',
        style : { visibility: card.held.value ? 'hidden' : 'visible' }
      }, resting())
    ])
  }
})
