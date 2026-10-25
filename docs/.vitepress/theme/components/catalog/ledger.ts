import { type PropType, type VNode, computed, defineComponent, h, mergeProps } from 'vue'

import * as catalog        from '../../../lib/shared/catalog/catalog.ts'
import { CATALOG }         from '../../../lib/shared/catalog/schemas.ts'
import { Choice, landing } from '../../controls/choice.ts'
import { iconed }          from '../gauges/lanes/glyph.ts'
import type { Inspection } from './inspection.ts'

/**
 * The bracket down the heads from the first service filling the shared row to
 * the second, lit while either of the two shows.
 */
function bracket(inspection: Inspection): VNode {
  const shared = catalog.GROUPS.find(group => group.places.length > 1)!
  const rows   = shared.places.map(place => catalog.GROUPS.findIndex(group => group.places.length === 1 && group.places[0] === place) + 1)
  return h('span', {
    'aria-hidden' : 'true',
    'class'       : ['tm-catalog-bracket', { 'tm-catalog-bracket-lit': lit(shared, inspection) }],
    'style'       : { '--tm-catalog-rows': `${Math.min(...rows)} / ${Math.max(...rows) + 1}` }
  })
}

/**
 * One column's chip: its name over a second line that never widens the chip,
 * a bar of the gauges holding the column at rest, and the value the gauge in
 * focus holds there. Picking it opens the place it is filled from, keeping the
 * open one where either service fills the column.
 */
function chip(name: string, label: string, inspection: Inspection): VNode {
  const gauge  = inspection.gauge.value
  const value  = gauge ? catalog.heldAt(gauge, name) : null
  const places = catalog.COLUMNS.find(column => column.name === name)!.places.map(place => place.filled)
  return h('button', mergeProps(inspection.marks(name), {
    'aria-label' : gauge
      ? `${name}, ${value ?? 'empty'} at ${catalog.placeOf(gauge)}`
      : `${name}, held by ${catalog.heldBy(name)} of ${catalog.GAUGES} gauges`,
    'class'      : ['tm-catalog-chip', {
      'tm-catalog-chip-empty'  : catalog.emptied(name),
      'tm-catalog-chip-none'   : gauge !== null && value === null,
      'tm-catalog-chip-picked' : inspection.picked.value === name,
      'tm-catalog-chip-shown'  : inspection.shown.value === name
    }],
    'onClick'    : () => { inspection.open(places.includes(inspection.opened.value) ? inspection.opened.value : places[0]!) },
    'style'      : { '--tm-catalog-share': catalog.heldBy(name) / catalog.GAUGES }
  }), [
    h('code', { class: 'tm-catalog-chip-name' }, label),
    gauge
      ? h('span', { class: 'tm-catalog-chip-line' }, value ?? 'empty')
      : h('span', { 'aria-hidden': 'true', 'class': 'tm-catalog-chip-meter' })
  ])
}

/**
 * A run of columns as chips, where columns of a row that share a stem up to
 * an underscore, as the survey's columns share `survey_`, stand as one
 * compound chip: the stem once, set quiet, and each column's own ending a chip
 * beside it, so a place's whole run stands on one line and a reader still
 * picks each column on its own.
 */
function compounded(names: readonly string[], inspection: Inspection): VNode[] {
  return [...Map.groupBy(names, name => stemOf(name) || name).values()].flatMap(run => run.length > 1
    ? [h('span', { class: 'tm-catalog-compound' }, [
      h('code', { class: 'tm-catalog-stem' }, stemOf(run[0]!)),
      ...run.map(name => chip(name, name.slice(stemOf(name).length), inspection))
    ])]
    : run.map(name => chip(name, name, inspection)))
}

/**
 * A place's head, its icon and its name beside how many columns it fills,
 * lit while it shows, which opens the place it names and previews it while a
 * reader points at it.
 */
function head(group: catalog.Group, at: number, inspection: Inspection, places: Choice<string>): VNode {
  const place = group.places[0]!
  return h('button', mergeProps(places.option(place.filled), {
    class          : ['tm-catalog-head', { 'tm-catalog-head-lit': inspection.showing.value === place.filled }],
    onPointerenter : () => { inspection.peeking.value = place.filled },
    onPointerleave : () => { inspection.peeking.value = null },
    style          : { '--tm-catalog-row': at },
    type           : 'button'
  }), [
    iconed(place.icon, 'tm-catalog'),
    h('span', { class: 'tm-catalog-head-name' }, place.short),
    h('span', { class: 'tm-catalog-head-count' }, String(catalog.filledBy(place.filled).length))
  ])
}

/**
 * Whether the place showing fills `group`.
 */
const lit = (group: catalog.Group, inspection: Inspection): boolean =>
  group.places.some(place => place.filled === inspection.showing.value)

/**
 * The line under the ledger, naming where the chips' second line reads from.
 */
function reading(inspection: Inspection): VNode {
  const gauge = inspection.gauge.value
  return h('p', { class: 'tm-catalog-reading' }, gauge
    ? [
      h('span', { class: 'tm-caps' }, inspection.pinned.value === gauge ? 'Held · the row at' : 'The row at'),
      h('b', {}, catalog.placeOf(gauge))
    ]
    : [h('span', { class: 'tm-caps' }, `Each bar is a column’s share of the ${catalog.GAUGES} gauges · point at a gauge for its row`)])
}

/**
 * Moves the focus along the ledger's chips with the arrow keys, Home, and End,
 * so a reader tabs into the run of chips once and walks it.
 */
function roving(event: KeyboardEvent): void {
  const all = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.tm-catalog-chip')]
  const at  = all.indexOf(event.target as HTMLElement)
  const to  = at < 0 ? undefined : landing(event.key, at, all.length)
  if (to === undefined) return
  event.preventDefault()
  event.stopPropagation()
  all[to]!.focus()
}

/**
 * One row of the ledger, the head of the place filling `group` beside its
 * columns, or the word Either beside the columns either service fills.
 */
function row(group: catalog.Group, at: number, inspection: Inspection, places: Choice<string>): VNode[] {
  const shared = group.places.length > 1
  return [
    shared
      ? h('span', { class: ['tm-caps', 'tm-catalog-either', { 'tm-catalog-either-lit': lit(group, inspection) }], style: { '--tm-catalog-row': at } }, 'Either')
      : head(group, at, inspection, places),
    h('div', {
      class : ['tm-catalog-cell', { 'tm-catalog-cell-lit': lit(group, inspection), 'tm-catalog-shared': shared }],
      style : { '--tm-catalog-row': at }
    }, compounded(group.columns.map(column => column.name), inspection))
  ]
}

/**
 * The stem a column's name opens on up to its first underscore, or nothing for
 * a name holding no underscore.
 */
const stemOf = (name: string): string => name.slice(0, name.indexOf('_') + 1)

/**
 * The Station Catalog's ledger, one column of rows, each place's head beside
 * the columns it fills, with the columns either service fills given a row of
 * their own between the two services and a bracket down the heads joining both
 * services to it, so the ledger reads top to bottom in the order the page
 * names the places. Every column is a chip whose second line is a bar of the
 * gauges holding it at rest, or the value the gauge pointed at or held holds
 * there, and picking one opens it in the card beneath.
 */
export const Ledger = defineComponent({
  name  : 'Ledger',
  props : { inspection: { required: true, type: Object as PropType<Inspection> } },

  setup({ inspection }) {
    // Every place the keys or a press open goes through `open`, which picks a column the place fills.
    const opened = computed({ get: () => inspection.opened.value, set: inspection.open })
    const places = new Choice(opened, CATALOG.places.map(place => place.filled))
    return () => h('div', { class: 'tm-catalog-ledgered' }, [
      h('div', mergeProps(places.group, {
        'aria-label' : 'Every column, in the row of the place that fills it',
        'class'      : ['tm-catalog-ledger', { 'tm-catalog-reading-row': inspection.gauge.value !== null }],
        'onKeydown'  : roving
      }), [bracket(inspection), ...catalog.GROUPS.flatMap((group, at) => row(group, at + 1, inspection, places))]),
      reading(inspection)
    ])
  }
})
