import { Choice, ToggleGroup }                           from '@tidemark/kit/controls'
import { flag }                                            from '@tidemark/kit/drawing'
import { tv }                                              from 'tailwind-variants/lite'
import { type PropType, type VNode, computed, defineComponent, mergeProps } from 'vue'

import * as catalog        from '../../../lib/shared/catalog/catalog.ts'
import { CATALOG }         from '../../../lib/shared/catalog/schemas.ts'
import { iconed }          from '../../shared/glyph.tsx'
import type { Inspection } from './inspection.ts'

/**
 * The parts of the ledger: one column of rows, a place's head beside its
 * columns, the columns either service fills in a row of their own between the
 * two services, which a bracket down the heads joins to both. Each column is a
 * chip of code over a second line that never widens it, its share of the
 * gauges as a bar at rest or the value the gauge in focus holds there, and
 * the columns sharing a stem stand as one compound chip, the stem set once and
 * quiet. A place showing lights its head, its row, and its glyph in the link,
 * and the line under the ledger says where the chips' second line reads from.
 * On a phone the heads stand over their rows, the bracket goes, and the line
 * under the ledger wraps onto a second line it keeps room for, a place's name
 * holding to one, cut short where it runs long.
 */
const PARTS = tv({
  slots: {
    caps     : 'caps text-quiet',
    count    : 'ml-auto font-numerals text-13 text-quiet tabular-nums',
    glyph    : 'size-15 flex-none fill-none stroke-current stroke-1.25 text-quiet group-data-lit:text-link',
    ledgered : 'grid grid-cols-1 gap-8',
    lights   : 'stroke-2.25',
    line     : 'h-12 w-0 min-w-full truncate text-11 leading-12 tabular-nums',
    name     : 'font-title text-16/1.2 whitespace-nowrap',
    named    : 'font-title text-17 font-400 max-40:max-w-full max-40:truncate',
    stem     : 'self-center bg-transparent py-0 pr-0 pl-7 text-12.5 text-quiet',

    bracket: [
      'col-start-1 row-placed my-22 -mr-9 w-9 self-stretch justify-self-end rounded-r-8 border-1.5 border-l-0',
      'border-rule data-lit:border-toronto-shown motion-safe:transition-colors motion-safe:duration-hover max-40:hidden'
    ],

    cell: [
      'col-start-2 row-placed flex min-w-0 flex-wrap items-center gap-6 rounded-8 py-4 motion-safe:transition-colors',
      'data-lit:wash-toronto-shown/8 motion-safe:duration-hover max-40:col-start-1 max-40:row-auto max-40:pl-30'
    ],

    chip: [
      'group inline-grid cursor-pointer justify-items-start gap-1 rounded-5 border bg-page px-6 pt-2 pb-3 text-left',
      'hover:border-toronto-shown focus-visible:outline-2 motion-safe:transition-colors motion-safe:duration-hover',
      'focus-visible:outline-offset-1 focus-visible:outline-link aria-pressed:border-toronto-shown',
      'aria-pressed:ground-toronto-shown/14 data-empty:border-dashed data-shown:border-toronto-shown'
    ],

    compound: 'inline-flex flex-wrap items-stretch gap-3 rounded-6 py-2 pr-2 inset-ring-1 inset-ring-rule',

    either: [
      'col-start-1 row-placed mr-8 justify-self-end caps text-quiet motion-safe:transition-colors',
      'data-lit:text-link motion-safe:duration-hover max-40:row-auto max-40:mt-4 max-40:mr-0 max-40:ml-12',
      'max-40:justify-self-start'
    ],

    head: [
      'group col-start-1 row-placed flex h-32 cursor-pointer items-center gap-8 rounded-6 pr-10 pl-8 text-left text-ink',
      'hover:bg-raised data-focus-visible:outline-2 motion-safe:transition-colors motion-safe:duration-hover',
      'data-focus-visible:outline-offset-1 data-focus-visible:outline-link data-lit:ground-toronto-shown/14',
      'max-40:row-auto max-40:justify-self-stretch'
    ],

    label  : 'bg-transparent p-0 text-12.5 leading-16 group-aria-pressed:text-link',
    ledger : 'grid grid-cols-ledger items-center gap-x-14 gap-y-2 border-y border-rule py-8 max-40:grid-cols-1',

    meter: [
      'relative h-12 w-0 min-w-full before:absolute before:inset-x-0 before:top-5 before:h-3 before:rounded-2',
      'before:bg-rule after:absolute after:top-5 after:left-0 after:h-3 after:w-portion after:rounded-2',
      'after:bg-toronto-shown motion-safe:after:transition-all motion-safe:after:duration-fade'
    ],

    reading: [
      'm-0 flex h-30 items-baseline gap-8 overflow-hidden whitespace-nowrap max-40:h-44 max-40:flex-wrap',
      'max-40:content-center max-40:gap-y-0 max-40:whitespace-normal'
    ]
  },

  variants: {
    compound : { false: { chip: 'border-rule' }, true: { chip: 'border-transparent' } },
    empty    : { false: { label: 'text-ink' }, true: { label: 'text-quiet' } },
    held     : { false: { line: 'font-text text-quiet italic' }, true: { line: 'font-numerals text-ink' } },
    shared   : { false: { cell: 'px-8' }, true: { cell: 'pr-8 pl-16' } }
  }
})

/**
 * The bracket down the heads from the first service filling the shared row to
 * the second, lit while either of the two shows.
 */
function bracket(inspection: Inspection): VNode {
  const shared = catalog.GROUPS.find(group => group.places.length > 1)!
  const rows   = shared.places.map(place => catalog.GROUPS.findIndex(group => group.places.length === 1 && group.places[0] === place) + 1)
  return (
    <span
      aria-hidden='true'
      class={PARTS().bracket()}
      data-bracket=''
      data-lit={flag(lit(shared, inspection))}
      style={{ '--tm-row': `${Math.min(...rows)} / ${Math.max(...rows) + 1}` }}
    />
  )
}

/**
 * One column's chip: its name over a second line that never widens the chip,
 * a bar of the gauges holding the column at rest, and the value the gauge in
 * focus holds there. Picking it opens the place it is filled from, keeping the
 * open one where either service fills the column. A chip in a compound chip
 * shows its edge only while it is reached, shown, or picked.
 */
function chip(name: string, label: string, inspection: Inspection, columns: ToggleGroup, compound: boolean): VNode {
  const gauge  = inspection.gauge.value
  const value  = gauge ? catalog.heldAt(gauge, name) : null
  const places = catalog.COLUMNS.find(column => column.name === name)!.places.map(place => place.filled)
  const parts  = PARTS({ compound, empty: catalog.emptied(name), held: value !== null })
  return (
    <button
      {...mergeProps(columns.item(name), {
        'aria-label': gauge
          ? `${name}, ${value ?? 'empty'} at ${catalog.placeOf(gauge)}`
          : `${name}, held by ${catalog.heldBy(name)} of ${catalog.GAUGES} gauges`,
        class          : parts.chip(),
        'data-column'  : name,
        'data-empty'   : flag(catalog.emptied(name)),
        'data-shown'   : flag(inspection.shown.value === name),
        onBlur         : inspection.release,
        onClick        : () => { inspection.open(places.includes(inspection.opened.value) ? inspection.opened.value : places[0]!) },
        onFocus        : () => { inspection.hold(name) },
        onPointerenter : () => { inspection.hold(name) },
        onPointerleave : inspection.release,
        style          : { '--tm-portion': `${catalog.heldBy(name) / catalog.GAUGES * 100}%` }
      })}
    >
      <code class={parts.label()}>{label}</code>
      {gauge ? <span class={parts.line()}>{value ?? 'empty'}</span> : <span aria-hidden='true' class={parts.meter()} />}
    </button>
  )
}

/**
 * A run of columns as chips, where columns of a row that share a stem up to
 * an underscore, as the survey's columns share `survey_`, stand as one
 * compound chip: the stem once, set quiet, and each column's own ending a chip
 * beside it, so a place's whole run stands on one line and a reader still
 * picks each column on its own.
 */
function compounded(names: readonly string[], inspection: Inspection, columns: ToggleGroup): VNode[] {
  return [...Map.groupBy(names, name => stemOf(name) || name).values()].flatMap(run => run.length > 1
    ? [(
      <span class={PARTS().compound()} data-compound=''>
        <code class={PARTS().stem()}>{stemOf(run[0]!)}</code>
        {run.map(name => chip(name, name.slice(stemOf(name).length), inspection, columns, true))}
      </span>
    )]
    : run.map(name => chip(name, name, inspection, columns, false)))
}

/**
 * A place's head, its icon and its name beside how many columns it fills,
 * lit while it shows, which opens the place it names and previews it while a
 * reader points at it.
 */
function head(group: catalog.Group, at: number, inspection: Inspection, places: Choice<string>): VNode {
  const place = group.places[0]!
  return (
    <label
      {...places.option(place.filled)}
      class={PARTS().head()}
      data-lit={flag(inspection.showing.value === place.filled)}
      data-place={place.filled}
      onPointerenter={() => { inspection.peeking.value = place.filled }}
      onPointerleave={() => { inspection.peeking.value = null }}
      style={{ '--tm-row': at, order: 2 * at - 1 }}
    >
      {places.radio(place.filled)}
      {iconed(place.icon, { icon: PARTS().glyph(), lights: PARTS().lights() })}
      <span class={PARTS().name()}>{place.short}</span>
      <span class={PARTS().count()}>{String(catalog.filledBy(place.filled).length)}</span>
    </label>
  )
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
  return (
    <p class={PARTS().reading()} data-reading=''>
      {gauge
        ? [
          <span class={PARTS().caps()}>{inspection.pinned.value === gauge ? 'Held · the row at' : 'The row at'}</span>,
          <b class={PARTS().named()}>{catalog.placeOf(gauge)}</b>
        ]
        : <span class={PARTS().caps()}>{`Each bar is a column’s share of the ${catalog.GAUGES} gauges · point at a gauge for its row`}</span>}
    </p>
  )
}

/**
 * The head of the place filling `group`, or the word Either for the shared row.
 */
function placeOf(group: catalog.Group, at: number, inspection: Inspection, places: Choice<string>): VNode {
  if (group.places.length > 1) {
    return (
      <span
        class={PARTS().either()}
        data-either=''
        data-lit={flag(lit(group, inspection))}
        style={{ '--tm-row': at, order: 2 * at - 1 }}
      >Either</span>
    )
  }
  return head(group, at, inspection, places)
}

/**
 * One row's column chips in the second column of the ledger.
 */
function cellOf(group: catalog.Group, at: number, inspection: Inspection, columns: ToggleGroup): VNode {
  const shared = group.places.length > 1
  return (
    <div
      class={PARTS({ shared }).cell()}
      data-lit={flag(lit(group, inspection))}
      style={{ '--tm-row': at, order: 2 * at }}
    >{compounded(group.columns.map(column => column.name), inspection, columns)}</div>
  )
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
    const opened  = computed({ get: () => inspection.opened.value, set: inspection.open })
    const places  = new Choice(opened, CATALOG.places.map(place => place.filled))
    const columns = new ToggleGroup(computed({
      get : () => [inspection.picked.value],
      set : next => { if (next[0]) inspection.picked.value = next[0] }
    }), { bothAxes: true, deselectable: false, multiple: false })
    return () => (
      <div class={PARTS().ledgered()}>
        <div class={PARTS().ledger()}>
          {bracket(inspection)}
          <div
            {...places.group}
            aria-label='Every place that fills the catalog'
            class='contents'
          >
            {catalog.GROUPS.map((group, at) => placeOf(group, at + 1, inspection, places))}
          </div>
          <div
            {...columns.root}
            aria-label='Every column, in the row of the place that fills it'
            class='contents'
          >
            {catalog.GROUPS.map((group, at) => cellOf(group, at + 1, inspection, columns))}
          </div>
        </div>
        {reading(inspection)}
      </div>
    )
  }
})
