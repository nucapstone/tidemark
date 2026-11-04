import { Stack }                         from '@tidemark/kit/controls'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { type PropType, type Ref, type VNode, computed, defineComponent, h, ref } from 'vue'

import * as catalog        from '../../../lib/shared/catalog/catalog.ts'
import * as svg            from '@tidemark/kit/drawing'
import { CATALOG }         from '../../../lib/shared/catalog/schemas.ts'
import { sites }           from '../../../lib/shared/gauges/map/stations.ts'
import { iconed }          from '../../shared/glyph.ts'
import { ColumnChart }     from './chart.ts'
import type { Inspection } from './inspection.ts'

/**
 * The gauges a reader points at or holds, every gauge standing where that one
 * stands, so a pier with two sensors stands out whole.
 */
type Focus = ReadonlySet<string>

/**
 * The first gauge at each place a gauge stands, which the foot reads each
 * place by, since every gauge standing there reads the same.
 */
const PLACES = sites().map(site => site[0]!.station)

/**
 * The gauges in a row along the coast, west to east, the one in focus grown
 * and ringed and the rest faded, with the towns the chart names under it, the
 * ones at either end set inward so no name runs past the row.
 */
function along(inspection: Inspection, focus: Focus): VNode {
  const named      = new Map(CATALOG.towns.map(town => [town.station, town.text]))
  const shown      = inspection.shown.value
  const { values } = catalog.valuesOf(shown)
  return h('div', { class: ['tm-catalog-along', { 'tm-catalog-focusing': focus.size > 0 }] }, [
    h('p', { class: 'tm-caps tm-catalog-caption' }, ['West', h('span', { 'aria-hidden': 'true', 'class': 'tm-catalog-rule' }), 'East']),
    h('ol', { 'aria-label': `What ${shown} holds at each gauge, west to east`, 'class': 'tm-catalog-row' }, catalog.ALONG.map((station, index) => {
      const at   = catalog.indexAt(station, shown)
      const here = focus.has(station)
      return h('li', { class: 'tm-catalog-spot' }, [
        dot(station, values[at]!, at, here, inspection),
        named.has(station)
          ? h('span', { 'aria-hidden': 'true', 'class': ['tm-caps', 'tm-catalog-row-town', {
            'tm-catalog-row-end'   : index > catalog.ALONG.length - 4,
            'tm-catalog-row-here'  : here,
            'tm-catalog-row-start' : index < 3
          }] }, named.get(station))
          : null
      ])
    }))
  ])
}

/**
 * The arc one gauge takes on the ring, the `index`th clockwise from the top,
 * with a gap either side of it.
 */
function arc(index: number): string {
  const { gap, r, size } = CATALOG.ring
  const step             = 360 / catalog.GAUGES
  const middle           = size / 2
  const [from, to]       = [index * step + gap / 2, (index + 1) * step - gap / 2].map(degrees => (degrees - 90) * Math.PI / 180) as [number, number]
  const at = (angle: number): string => `${svg.fmt(middle + r * Math.cos(angle))} ${svg.fmt(middle + r * Math.sin(angle))}`
  return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}`
}

/**
 * The card's band: the column's name and each place filling it, every
 * column's in one stack so the band keeps one height, beside the ring.
 */
const band = (shown: string): VNode => h('div', { class: 'tm-card-band tm-catalog-band' }, [
  h(Stack, { class: 'tm-catalog-names', shown }, () => catalog.COLUMNS.map(column => h('p', { class: 'tm-catalog-name', key: column.name }, [
    h('code', { class: 'tm-catalog-column' }, column.name),
    h('span', { class: 'tm-catalog-from' }, column.places.map(place => h('span', { class: 'tm-catalog-from-one' }, [
      iconed(place.icon, 'tm-catalog'),
      place.short
    ])))
  ]))),
  ring(shown)
])

/**
 * The values as one bar, a run per value as long as its share of the gauges,
 * each lighting its gauges.
 */
const bar = (inspection: Inspection): VNode => h('div', { 'aria-hidden': 'true', 'class': 'tm-catalog-bar' },
  catalog.valuesOf(inspection.shown.value).values.map((one, index) => h('span', {
    ...reaches(inspection.lit, index),
    class : ['tm-catalog-run', ...hollow(one), { 'tm-catalog-off': unlit(index, inspection) }],
    style : { '--tm-catalog-hue': one.hue, 'flexGrow': one.stations.length }
  })))

/**
 * One gauge's dot in the row, in the hue of what it holds, which a reader
 * points at or presses to hold, as on the chart.
 */
function dot(station: string, one: catalog.Value, at: number, here: boolean, inspection: Inspection): VNode {
  const held = catalog.siteOf(inspection.pinned.value).includes(station)
  return h('button', {
    ...reaches(inspection.pointed, station),
    'aria-label'   : `${catalog.placeOf(station)}, ${catalog.valueAt(station, inspection.shown.value) ?? 'empty'}`,
    'aria-pressed' : String(held),
    'class'        : ['tm-catalog-gauge', ...hollow(one), { 'tm-catalog-here': here, 'tm-catalog-off': unlit(at, inspection) }],
    'onClick'      : () => { inspection.pinned.value = held ? null : station },
    'style'        : { '--tm-catalog-hue': one.hue },
    'type'         : 'button'
  })
}

/**
 * The foot: which gauges hold the column, or the gauge in focus by name with
 * what it holds, stamped while a reader holds it. Every reading it can give,
 * the place of each gauge pointed at and held, stands in one stack, so the
 * well keeps the height of the tallest and the card never moves as a reader
 * points from gauge to gauge.
 */
function foot(inspection: Inspection): VNode {
  const shown = inspection.shown.value
  const gauge = inspection.gauge.value
  return h('div', { class: 'tm-card-well tm-catalog-foot' }, h(Stack, {
    class : 'tm-catalog-readings',
    cut   : true,
    shown : gauge === null ? '' : keyOf(gauge, inspection.pinned.value === gauge)
  }, () => [
    h('p', { class: 'tm-catalog-reading-line', key: '' }, catalog.whoHolds(shown)),
    ...PLACES.flatMap(station => [false, true].map(held => reading(shown, station, held)))
  ]))
}

/**
 * What the column `name` holds at each gauge standing where `station` stands,
 * or the word empty, each beside its swatch in that value's hue so the two
 * wrap onto a line together.
 */
function heldHere(name: string, station: string): VNode[] {
  const { each, values } = catalog.valuesOf(name)
  return catalog.siteOf(station).map(one => {
    const value = catalog.valueAt(one, name)
    const found = values[catalog.indexAt(one, name)]!
    return h('span', { class: 'tm-catalog-held-one' }, [
      h('span', { 'aria-hidden': 'true', 'class': ['tm-catalog-swatch', ...hollow(found)], 'style': { '--tm-catalog-hue': found.hue } }),
      value === null ? h('i', { class: 'tm-catalog-none' }, 'empty') : h('span', { class: each ? 'tm-catalog-said' : 'tm-catalog-value' }, value)
    ])
  })
}

/**
 * The class a value's swatch, run, and dot take, which leaves an empty gauge's
 * hollow.
 */
const hollow = (one: catalog.Value): string[] => one.value === null ? ['tm-catalog-hollow'] : []

/**
 * The key: a row per value with its swatch and how many gauges hold it, each
 * lighting its gauges, and the row of the value the gauge in focus holds lit.
 * A compact card's rows light under a pointer alone, since its chart's pins
 * already take the keyboard.
 */
function key(inspection: Inspection, focus: Focus, compact: boolean): VNode {
  const shown            = inspection.shown.value
  const { each, values } = catalog.valuesOf(shown)
  return h('ul', { 'aria-label': `What ${shown} holds across the gauges`, 'class': 'tm-catalog-key' }, values.map((one, index) => h('li', {}, h(compact ? 'span' : 'button', {
    ...reaches(inspection.lit, index),
    class : ['tm-catalog-key-row', { 'tm-catalog-here': one.stations.some(station => focus.has(station)), 'tm-catalog-off': unlit(index, inspection) }],
    style : { '--tm-catalog-hue': one.hue },
    type  : compact ? undefined : 'button'
  }, [
    h('span', { 'aria-hidden': 'true', 'class': ['tm-catalog-swatch', ...hollow(one)] }),
    one.value === null || each
      ? h('i', { class: 'tm-catalog-none' }, one.value === null ? 'Empty' : 'A value of its own')
      : h('span', { class: 'tm-catalog-value' }, one.value),
    h('span', { class: 'tm-catalog-number' }, String(one.stations.length))
  ]))))
}

/**
 * The key of the foot's reading of the place `station` stands, held or only
 * pointed at.
 */
const keyOf = (station: string, held: boolean): string => `${catalog.siteOf(station)[0]}${held ? ' held' : ''}`

/**
 * What a mark takes to set `held` to `value` while a reader points at it or
 * the focus rests on it, and to clear it once they leave.
 */
const reaches = <T>(held: Ref<T | null>, value: T): Record<string, () => void> => ({
  onBlur         : () => { held.value = null },
  onFocus        : () => { held.value = value },
  onPointerenter : () => { held.value = value },
  onPointerleave : () => { held.value = null }
})

/**
 * The foot's reading of the place `station` stands, by name beside what the
 * column `name` holds there, stamped where a reader holds it.
 */
const reading = (name: string, station: string, held: boolean): VNode =>
  h('p', { class: ['tm-catalog-reading-line', 'tm-catalog-pointed'], key: keyOf(station, held) }, [
    held ? h('span', { class: 'tm-stamp tm-catalog-held-stamp' }, 'Held') : null,
    h('span', { class: 'tm-catalog-town-name' }, catalog.placeOf(station)),
    ...heldHere(name, station)
  ])

/**
 * How many gauges hold a value in the column `name`, as a ring of every gauge
 * in the order the coast runs, each in the hue of what it holds, around the
 * count, which a screen reader reads as one picture named by the count.
 */
function ring(name: string): VNode {
  const { values } = catalog.valuesOf(name)
  const held       = catalog.heldBy(name)
  return h('p', {
    'aria-label' : `${held} of the ${catalog.GAUGES} gauges hold a value`,
    'class'      : 'tm-catalog-count',
    'role'       : 'img'
  }, [
    h('span', { 'aria-hidden': 'true', 'class': 'tm-caps tm-catalog-count-words' }, ['Gauges with', h('br'), 'a value']),
    h('span', { 'aria-hidden': 'true', 'class': 'tm-catalog-ring' }, [
      h('svg', { viewBox: `0 0 ${CATALOG.ring.size} ${CATALOG.ring.size}` }, catalog.ALONG.map((station, index) => {
        const one = values[catalog.indexAt(station, name)]!
        return h('path', { 'class': ['tm-catalog-arc', ...hollow(one)], 'd': arc(index), 'style': { '--tm-catalog-hue': one.hue } })
      })),
      h('b', { class: 'tm-catalog-ring-number' }, String(held))
    ])
  ])
}

/**
 * Whether the key lights a value other than the `index`th, which dims every
 * mark of that one.
 */
const unlit = (index: number, inspection: Inspection): boolean => inspection.lit.value !== null && inspection.lit.value !== index

/**
 * The Station Catalog's card, the site's own card with the picked column's
 * name and the places filling it on its band beside a ring of every gauge, the
 * column's sentence and the site's coast chart in its body with the gauges in
 * a row along the coast beneath it, and the line naming the gauge in focus in
 * the well at its foot. A gauge pointed at or held, on the chart or in the row,
 * stands out from everything else: it grows and is named on the chart, its dot
 * grows in the row, its value lights in the key, and every other gauge, dot,
 * and town fades. A screen reader hears the gauge a reader holds, by name.
 *
 * A `compact` card leaves out the column's sentence and the row along the
 * coast, since the chart's pins already stand for each gauge, and sets the
 * chart beside a column holding the bar, the key, and the foot, so it fits a
 * frame smaller than the page's column.
 */
export const RingCard = defineComponent({
  name  : 'RingCard',
  props : {
    compact    : { default: false, type: Boolean },
    inspection : { required: true, type: Object as PropType<Inspection> }
  },

  setup(props) {
    const { compact, inspection } = props
    const frame                   = ref<HTMLElement>()
    const narrow                  = useMediaQuery('(width < 40rem)')
    const { width }               = useElementSize(frame)
    const focus                   = computed<Focus>(() => new Set(catalog.siteOf(inspection.gauge.value)))

    const chart = (height: number, sea: VNode[]): VNode => h('div', { class: 'tm-catalog-frame', ref: frame }, [h(ColumnChart, {
      column  : inspection.shown.value,
      focus   : inspection.gauge.value,
      height  : height,
      lit     : inspection.lit.value,
      onPin   : (station: string | null) => { inspection.pinned.value = station },
      onPoint : (station: string | null) => { inspection.pointed.value = station },
      pinned  : inspection.pinned.value,
      width   : width.value || CATALOG.chart.full
    }, () => sea)])
    const held = (): VNode => h('p', { 'aria-live': 'polite', 'class': 'visually-hidden' },
      inspection.pinned.value ? `${catalog.placeOf(inspection.pinned.value)} held` : '')

    return () => compact
      ? h('div', { class: 'tm-card tm-catalog-card tm-catalog-compact' }, [
        band(inspection.shown.value),
        h('div', { class: 'tm-catalog-body' }, [
          chart(CATALOG.chart.compact, []),
          h('div', { class: 'tm-catalog-aside' }, [bar(inspection), key(inspection, focus.value, true), foot(inspection)])
        ]),
        held()
      ])
      : h('div', { class: 'tm-card tm-catalog-card' }, [
        band(inspection.shown.value),
        h('div', { class: 'tm-catalog-body' }, [
          h(Stack, { class: 'tm-catalog-says', shown: inspection.shown.value }, () => catalog.COLUMNS.map(column => h('p', { class: 'tm-catalog-lead', key: column.name }, `${column.holds}.`))),
          chart(narrow.value ? CATALOG.chart.narrow : CATALOG.chart.wide, [h('div', { class: 'tm-catalog-sea' }, [bar(inspection), key(inspection, focus.value, false)])]),
          along(inspection, focus.value)
        ]),
        foot(inspection),
        held()
      ])
  }
})
