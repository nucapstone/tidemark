import { Card, markKey, reaching } from '@tidemark/kit/chrome'
import { PAUSES }                  from '@tidemark/kit/drawing'
import { tv }                      from 'tailwind-variants/lite'
import { type VNode, capitalize, defineComponent, withKeys, withModifiers } from 'vue'

import * as coast     from '../../../../lib/shared/gauges/map/coast.ts'
import * as gauges    from '../../../../lib/shared/gauges/map/stations.ts'
import { gaugeMarks } from '../../../shared/gauges.ts'

type Site = readonly gauges.Station[]

const FACTS   = ['operator', 'vendor', 'sensor', 'datum', 'retired'] as const
const SITES   = gauges.sites()

/**
 * The parts of the gauge map, the chart on the sunken ground of a frame, the
 * key standing in the plate's lower right corner clear of the rail the plate
 * draws at its foot, and the words beneath it. A gauge's card bands its name in
 * the display face and its coordinates in the hue of its kind, the
 * coordinates on the card's own surface rather than on the band's tint, then
 * sets each fact the catalog publishes beside its label on the first baseline
 * of the value, the two set in different faces at different sizes, and closes
 * on the sentence its vertical reference stands on.
 */
const PARTS = tv({
  slots: {
    card   : 'pointer-events-none w-station-card',
    coords : 'inline-block rounded-3 bg-elevated px-6.4 py-1.92 font-numerals text-10.24 tracking-0.06 text-quiet tabular-nums',
    facts  : 'm-0 grid grid-cols-facts items-baseline gap-x-9.6 gap-y-2.4 px-12.8 py-9.6 text-11.52',
    frame  : 'relative',
    key    : 'right-11.2 bottom-chart-key',
    label  : 'tm-caps text-quiet',
    map    : 'relative rounded-8 border border-rule bg-sunken p-8',
    name   : 'tm-card-band block px-12.8 pt-8 pb-6.4 font-title text-15.2 text-hue-text',
    plate  : 'wide-children',
    rest   : 'tm-caps text-center text-quiet',
    says   : 'tm-card-well m-0 px-12.8 py-8.8 text-12.16 text-quiet',
    value  : 'm-0 wrap-anywhere text-ink',
    where  : 'tm-card-band block px-12.8 pb-8.8'
  }
})()

const degrees = (station: gauges.Station): string =>
  `${Math.abs(station.latitude).toFixed(4)}° N, ${Math.abs(station.longitude).toFixed(4)}° W`

const listed = (values: readonly (string | null)[]): string | null =>
  [...new Set(values.filter(one => one !== null).map(capitalize))].join(', ') || null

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
  const hued     = gauges.huedOf(standing)
  return (
    <div {...card.seated} class={PARTS.card()} data-standing={standing} style={{ ...hued, '--tm-card-hue': hued['--tm-hue'] }}>
      <div>
        <span class={PARTS.name()} data-name=''>{place.name}</span>
        <span class={PARTS.where()}><span class={PARTS.coords()} data-coords=''>{degrees(place)}</span></span>
        <dl class={PARTS.facts()} data-facts=''>
          {FACTS.flatMap(fact => {
            const held = listed(site.map(one => one[fact]))
            return held ? [<dt class={PARTS.label()}>{capitalize(fact)}</dt>, <dd class={PARTS.value()}>{held}</dd>] : []
          })}
        </dl>
      </div>
      <p class={PARTS.says()} data-says=''>{gauges.STANDING[standing]}</p>
    </div>
  )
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
    card.marking()

    const reach = (event: Event): void => {
      const at = reaching(event.target, 'station')
      if (!at) return
      card.hold()
      const site = gauges.SITE_OF.get(at.dataset.station!)
      if (at === card.mark.value || !site) return
      card.open(site, at)
    }
    const shut  = withKeys((_event: KeyboardEvent) => { card.release() }, ['esc'])
    const press = withKeys(withModifiers(reach, ['prevent']), ['enter', 'space'])
    const keyed = (event: KeyboardEvent): void => {
      shut(event)
      press(event)
    }

    return () => (
      <div
        class={PARTS.map()}
        onFocusin={reach}
        onFocusout={card.release}
        onKeydown={keyed}
        onPointerleave={card.release}
        onPointermove={reach}
      >
        <div class={PARTS.frame()}>
          <div class={PARTS.plate()} data-plate='' innerHTML={chart} />
          {markKey(PARTS.key(), gaugeMarks())}
        </div>
        {card.shown(site => stationCard(site, card))}
        <p class={PARTS.rest()} data-rest='' style={{ visibility: card.held.value ? 'hidden' : 'visible' }}>{resting()}</p>
      </div>
    )
  }
})
