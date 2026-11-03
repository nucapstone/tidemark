import { Stack }           from '@tidemark/kit/controls'
import { flag }            from '@tidemark/kit/drawing'
import { tv }              from 'tailwind-variants/lite'
import type { Ref, VNode } from 'vue'

import * as catalog        from '../../../lib/shared/catalog/catalog.ts'
import { CATALOG }         from '../../../lib/shared/catalog/schemas.ts'
import { sites }           from '../../../lib/shared/gauges/map/stations.ts'
import type { Inspection } from './inspection.ts'

/**
 * The gauges a reader points at or holds, every gauge standing where that one
 * stands, so a pier with two sensors stands out whole.
 */
export type Focus = ReadonlySet<string>

/**
 * The marks a column's values take, each in the hue of its value, an empty
 * gauge's left hollow. The bar runs a value as long as its share of the
 * gauges, an empty run hatched. The key sets a row per value with its swatch
 * and how many gauges hold it, washing a row in its hue under the pointer or
 * while the gauge in focus holds it. The row along the coast sets each gauge
 * as a dot, west to east, the one in focus grown and ringed in the ink, with
 * the towns the chart names under it, the ones near either end set inward so
 * no name runs past the row, which a phone leaves out. A value the key lights
 * dims every mark of the others, and a gauge in focus fades every other dot
 * and town. The foot reads in the room of two lines and the gap between them,
 * three on a phone, so the well stands one height whichever column is shown,
 * a held gauge's reading stamped, and a compact card's foot stands in a well
 * of its own whose gauge name takes a line of its own, cut short.
 */
const PARTS = tv({
  slots: {
    along   : 'grid gap-6',
    bar     : 'flex h-8 gap-3',
    caption : 'tm-caps m-0 flex items-center gap-10 text-quiet',
    foot    : 'tm-card-well',
    held    : 'tm-stamp mr-2 self-center px-5 pt-3 pb-2 text-9.5',
    keys    : 'm-0 grid list-none gap-1 p-0 *:m-0',
    line    : 'flex-1 border-t border-dashed border-rule',
    none    : 'text-14/1.4 text-quiet',
    named   : 'font-title leading-1.3 font-400 text-ink',
    number  : 'ml-auto font-numerals text-13/1.4 font-400 text-quiet tabular-nums',
    one     : 'inline-flex min-w-0 items-baseline gap-8',
    run     : 'min-w-5 basis-0 rounded-3 data-off:opacity-30 motion-safe:transition-opacity motion-safe:duration-fade',
    said    : 'text-14/1.4',
    spot    : 'relative m-0 grid justify-items-center',
    spots   : 'm-0 grid list-none auto-cols-fr grid-flow-col p-0 pb-18 max-40:pb-4',
    swatch  : 'size-11 flex-none rounded-pill',
    value   : 'font-numerals text-13/1.4 font-400 wrap-anywhere text-ink',

    reading: [
      'm-0 flex min-h-two-lines flex-wrap content-start items-baseline gap-x-8 gap-y-4 text-quiet',
      'max-40:min-h-three-lines'
    ],

    dot: [
      'size-13 cursor-pointer rounded-pill focus-visible:outline-2 motion-safe:transition motion-safe:duration-fade',
      'focus-visible:outline-offset-2 focus-visible:outline-link data-faded:opacity-20 data-here:grown',
      'data-here:shadow-sighted data-here:ring-0 data-here:inset-ring-0 data-off:opacity-25 max-40:size-8'
    ],

    row: [
      'flex w-full items-center gap-8 rounded-5 px-4 py-2 text-left hover:wash-hue/12 motion-safe:transition',
      'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-link motion-safe:duration-fade',
      'data-here:wash-hue/12 data-off:opacity-40'
    ],

    town: [
      'tm-caps absolute top-18 text-10 whitespace-nowrap text-quiet motion-safe:transition-opacity',
      'data-faded:opacity-20 data-here:text-ink motion-safe:duration-fade max-40:hidden'
    ]
  },

  variants: {
    aside    : { false: {}, true: { bar: 'mt-2' } },
    centered : { false: {}, true: { swatch: 'self-center' } },
    compact: {
      false: {
        foot    : 'border-t border-rule px-22 pt-12 pb-10 max-40:px-15 max-40:py-10',
        named   : 'text-17 max-40:max-w-full max-40:min-w-0 max-40:flex-1 max-40:truncate',
        reading : 'text-15/1.5',
        row     : 'cursor-pointer'
      },
      true: {
        foot    : 'mt-auto rounded-6 border border-rule px-9 py-6',
        named   : 'min-w-0 grow basis-full truncate text-16',
        reading : 'text-14/1.45',
        row     : 'cursor-default'
      }
    },

    seat     : { end: { town: 'right-0' }, middle: { town: 'left-1/2 -translate-x-1/2' }, start: { town: 'left-0' } },

    hollow: {
      false : { dot: 'bg-hue ring-1.5 ring-page', run: 'bg-hue', swatch: 'bg-hue' },
      true  : { dot: 'bg-page inset-ring-1 inset-ring-muted-shown', run: 'ringed-quiet/45 hatched', swatch: 'bg-page inset-ring-1 inset-ring-muted-shown' }
    }
  }
})

/**
 * Whether a value stands for the gauges a column leaves empty, marked hollow.
 */
const hollow = (one: catalog.Value): boolean => one.value === null

/**
 * What a mark takes to set `held` to `value` while a reader points at it or
 * the focus rests on it, and to clear it once they leave.
 */
const reaches = <T,>(held: Ref<T | null>, value: T): Record<string, () => void> => ({
  onBlur         : () => { held.value = null },
  onFocus        : () => { held.value = value },
  onPointerenter : () => { held.value = value },
  onPointerleave : () => { held.value = null }
})

/**
 * Whether the key lights a value other than the `index`th, which dims every
 * mark of that one.
 */
const unlit = (index: number, inspection: Inspection): boolean => inspection.lit.value !== null && inspection.lit.value !== index

/**
 * The gauges in a row along the coast, west to east, the one in focus grown
 * and ringed and the rest faded, with the towns the chart names under it.
 */
export function along(inspection: Inspection, focus: Focus): VNode {
  const named      = new Map(CATALOG.towns.map(town => [town.station, town.text]))
  const shown      = inspection.shown.value
  const { values } = catalog.valuesOf(shown)
  return (
    <div class={PARTS().along()} data-along=''>
      <p class={PARTS().caption()}>West<span aria-hidden='true' class={PARTS().line()} />East</p>
      <ol aria-label={`What ${shown} holds at each gauge, west to east`} class={PARTS().spots()}>
        {catalog.ALONG.map((station, index) => {
          const at   = catalog.indexAt(station, shown)
          const here = focus.has(station)
          const seat = index < 3 ? 'start' : index > catalog.ALONG.length - 4 ? 'end' : 'middle'
          return (
            <li class={PARTS().spot()}>
              {dot(station, values[at]!, at, here, focus, inspection)}
              {named.has(station)
                ? (
                  <span aria-hidden='true' class={PARTS({ seat }).town()} data-faded={flag(focus.size > 0 && !here)} data-here={flag(here)}>
                    {named.get(station)}
                  </span>
                )
                : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/**
 * The values as one bar, a run per value as long as its share of the gauges,
 * each lighting its gauges, a little lower beside a compact card's chart.
 */
export const bar = (inspection: Inspection, aside: boolean): VNode => (
  <div aria-hidden='true' class={PARTS({ aside }).bar()}>
    {catalog.valuesOf(inspection.shown.value).values.map((one, index) => (
      <span
        {...reaches(inspection.lit, index)}
        class={PARTS({ hollow: hollow(one) }).run()}
        data-off={flag(unlit(index, inspection))}
        style={{ '--tm-hue': one.hue, 'flexGrow': one.stations.length }}
      />
    ))}
  </div>
)

/**
 * One gauge's dot in the row, in the hue of what it holds, which a reader
 * points at or presses to hold, as on the chart.
 */
function dot(station: string, one: catalog.Value, at: number, here: boolean, focus: Focus, inspection: Inspection): VNode {
  const held  = catalog.siteOf(inspection.pinned.value).includes(station)
  const faded = focus.size > 0 && !here
  return (
    <button
      {...reaches(inspection.pointed, station)}
      aria-label={`${catalog.placeOf(station)}, ${catalog.valueAt(station, inspection.shown.value) ?? 'empty'}`}
      aria-pressed={held}
      class={PARTS({ hollow: hollow(one) }).dot()}
      data-faded={flag(faded)}
      data-gauge={station}
      data-here={flag(here)}
      data-off={flag(!faded && unlit(at, inspection))}
      onClick={() => { inspection.pinned.value = held ? null : station }}
      style={{ '--tm-hue': one.hue }}
      type='button'
    />
  )
}

/**
 * The key: a row per value with its swatch and how many gauges hold it, each
 * lighting its gauges, and the row of the value the gauge in focus holds lit.
 * A compact card's rows light under a pointer alone, since its chart's pins
 * already take the keyboard.
 */
export function key(inspection: Inspection, focus: Focus, compact: boolean): VNode {
  const shown            = inspection.shown.value
  const { each, values } = catalog.valuesOf(shown)
  const Row              = compact ? 'span' : 'button'
  return (
    <ul aria-label={`What ${shown} holds across the gauges`} class={PARTS().keys()}>
      {values.map((one, index) => (
        <li>
          <Row
            {...reaches(inspection.lit, index)}
            class={PARTS({ compact }).row()}
            data-here={flag(one.stations.some(station => focus.has(station)))}
            data-off={flag(unlit(index, inspection))}
            data-row=''
            style={{ '--tm-hue': one.hue }}
            type={compact ? undefined : 'button'}
          >
            {swatch(one)}
            {one.value === null || each
              ? <i class={PARTS().none()}>{one.value === null ? 'Empty' : 'A value of its own'}</i>
              : <span class={PARTS().value()}>{one.value}</span>}
            <span class={PARTS().number()}>{String(one.stations.length)}</span>
          </Row>
        </li>
      ))}
    </ul>
  )
}

/**
 * The first gauge at each place a gauge stands, which the foot reads each
 * place by, since every gauge standing there reads the same.
 */
const PLACES = sites().map(site => site[0]!.station)

/**
 * The foot: which gauges hold the column, or the gauge in focus by name with
 * what it holds, stamped while a reader holds it. Every reading it can give,
 * the place of each gauge pointed at and held, stands in one stack, so the
 * well keeps the height of the tallest and the card never moves as a reader
 * points from gauge to gauge.
 */
export function foot(inspection: Inspection, compact: boolean): VNode {
  const shown = inspection.shown.value
  const gauge = inspection.gauge.value
  return (
    <div class={PARTS({ compact }).foot()} data-foot=''>
      <Stack cut={true} shown={gauge === null ? '' : keyOf(gauge, inspection.pinned.value === gauge)}>
        {{
          default: () => [
            <p class={PARTS({ compact }).reading()} key=''>{catalog.whoHolds(shown)}</p>,
            ...PLACES.flatMap(station => [false, true].map(held => reading(shown, station, held, compact)))
          ]
        }}
      </Stack>
    </div>
  )
}

/**
 * The key of the foot's reading of where `station` stands, held or pointed at.
 */
const keyOf = (station: string, held: boolean): string => `${catalog.siteOf(station)[0]}${held ? ' held' : ''}`

/**
 * The foot's reading of the place `station` stands, by name beside what the
 * column `name` holds at each gauge standing there, the word empty where it
 * holds nothing, each beside its swatch in that value's hue so the two wrap
 * onto a line together, stamped where a reader holds it.
 */
function reading(name: string, station: string, held: boolean, compact: boolean): VNode {
  const { each, values } = catalog.valuesOf(name)
  return (
    <p class={PARTS({ compact }).reading()} key={keyOf(station, held)}>
      {held ? <span class={PARTS().held()}>Held</span> : null}
      <span class={PARTS({ compact }).named()} data-named=''>{catalog.placeOf(station)}</span>
      {catalog.siteOf(station).map(one => {
        const value = catalog.valueAt(one, name)
        return (
          <span class={PARTS().one()}>
            {swatch(values[catalog.indexAt(one, name)]!, true)}
            {value === null ? <i class={PARTS().none()}>empty</i> : <span class={each ? PARTS().said() : PARTS().value()}>{value}</span>}
          </span>
        )
      })}
    </p>
  )
}

/**
 * A value's swatch in its hue, hollow where it stands for an empty gauge, set
 * on the middle of its line where it shares one with words.
 */
const swatch = (one: catalog.Value, centered = false): VNode => (
  <span aria-hidden='true' class={PARTS({ centered, hollow: hollow(one) }).swatch()} style={{ '--tm-hue': one.hue }} />
)
