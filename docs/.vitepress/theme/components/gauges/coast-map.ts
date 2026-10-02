import { type VNode, capitalize, defineComponent, h, mergeProps, watch, withKeys, withModifiers } from 'vue'

import * as coast                     from '../../../lib/shared/gauges/coast.ts'
import { of }                         from '../../../lib/shared/drawing/paint.ts'
import * as gauges                    from '../../../lib/shared/gauges/stations.ts'
import { PAUSES }                     from '../../../lib/shared/timing.ts'
import { Card }                       from '../../card.ts'
import { type Named, drawn, markKey } from '../../controls/key.ts'
import { reaching }                   from '../../reaching.ts'

type Site = readonly gauges.Station[]

const FACTS       = ['operator', 'vendor', 'sensor', 'datum', 'retired'] as const
export const OPEN = 'data-open'
const SITES       = gauges.sites()
const SITE_OF     = new Map(SITES.flatMap(site => site.map(one => [one.station, site] as const)))

const degrees = (station: gauges.Station): string =>
  `${Math.abs(station.latitude).toFixed(4)}° N, ${Math.abs(station.longitude).toFixed(4)}° W`

/**
 * Each mark the catalog's gauges take, as the gauge map draws it and names it,
 * in the hue of its kind.
 */
export const gaugeMarks = (): Named[] => gauges.KEY.map(one => ({
  hue  : of(gauges.toneOf(one.mark)),
  mark : drawn(coast.keyMark(one.mark)),
  name : one.name
}))

/**
 * The key in the chart's lower corner, naming each mark as a reader reaches for
 * it.
 */
const key = (): VNode => markKey('tm-chart-key', gaugeMarks())

const listed = (values: readonly (string | null)[]): string | null =>
  [...new Set(values.filter(one => one !== null).map(gauges.spelled))].join(', ') || null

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
