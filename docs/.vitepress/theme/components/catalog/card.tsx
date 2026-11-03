import { Stack }                         from '@tidemark/kit/controls'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { tv }                            from 'tailwind-variants/lite'
import { type PropType, type Ref, type VNode, computed, defineComponent, ref } from 'vue'

import * as catalog                          from '../../../lib/shared/catalog/catalog.ts'
import { CATALOG }                           from '../../../lib/shared/catalog/schemas.ts'
import { iconed }                            from '../../shared/glyph.tsx'
import { ColumnChart }                       from './chart.tsx'
import type { Inspection }                   from './inspection.ts'
import { type Focus, along, bar, foot, key } from './values.tsx'

/**
 * The parts of the card. Its band sets the column's name in the link and each
 * place filling it beside the ring of every gauge, which counts the gauges
 * holding a value in the display face trimmed to its figures, so it stands in
 * the ring's true middle. The body sets the column's sentence over the chart,
 * whose frame holds the bar and the key on the sea, which on a phone stands
 * under the chart while the ring's words go. A compact card stands in First
 * Soundings' window on the window's own ground, setting its chart beside a
 * column holding the bar, the key, and the foot.
 */
const PARTS = tv({
  slots: {
    arc    : 'fill-none stroke-5.5',
    aside  : 'flex min-w-0 flex-col gap-8',
    band   : 'tm-card-band grid grid-cols-tile items-center gap-16 max-40:gap-10',
    body   : 'grid',
    card   : 'tm-card grid grid-cols-1',
    column : 'bg-transparent p-0 text-19/1.3 font-500 text-link',
    count  : 'm-0 flex items-center gap-12',
    frame  : 'relative overflow-hidden rounded-8 border border-rule',
    from   : 'inline-flex flex-wrap gap-x-12 gap-y-4 text-14 text-quiet',
    glyph  : 'size-13 flex-none fill-none stroke-current stroke-1.25',
    lead   : 'm-0 text-16/1.55',
    lights : 'stroke-2.25',
    name   : 'm-0 flex flex-wrap items-baseline gap-x-14 gap-y-4',
    names  : '*:content-center',
    number : 'relative font-title text-18 leading-1 font-400 lining-nums tabular-nums trim-cap',
    place  : 'inline-flex items-center gap-4 text-ink',
    ring   : 'relative grid size-54 place-items-center',
    rings  : 'absolute inset-0 size-full',
    says   : '*:content-start',
    words  : 'tm-caps text-right leading-1.35 text-quiet max-40:hidden',

    sea: [
      'absolute right-1/40 bottom-2/25 grid w-sea gap-10 rounded-6 border border-rule wash-page/90 px-12 pt-12 pb-8',
      'max-40:static max-40:mx-12 max-40:mt-8 max-40:mb-12 max-40:min-h-112 max-40:w-auto max-40:content-start',
      'max-40:border-0 max-40:bg-transparent max-40:p-0'
    ]
  },

  variants: {
    compact: {
      false: {
        band : 'px-22 py-10 max-40:px-15',
        body : 'grid-cols-1 gap-14 px-22 pt-14 pb-16 max-40:px-15 max-40:pt-12 max-40:pb-14'
      },
      true: {
        band : 'px-14 py-8',
        body : 'grid-cols-compact gap-12 px-12 py-10',
        card : 'm-0 rounded-none border-0 shadow-none outline-none'
      }
    },

    hollow: {
      false : { arc: 'stroke-hue' },
      true  : { arc: 'stroked-muted-shown/30' }
    }
  }
})

/**
 * The arc one gauge takes on the ring, the `index`th clockwise from the top,
 * with a gap either side of it.
 */
function arc(index: number): string {
  const { gap, r, size } = CATALOG.ring
  const step             = 360 / catalog.GAUGES
  const middle           = size / 2
  const [from, to]       = [index * step + gap / 2, (index + 1) * step - gap / 2].map(degrees => (degrees - 90) * Math.PI / 180) as [number, number]
  return `M${middle + r * Math.cos(from)} ${middle + r * Math.sin(from)}A${r} ${r} 0 0 1 ${middle + r * Math.cos(to)} ${middle + r * Math.sin(to)}`
}

/**
 * The card's band: the column's name and each place filling it, every
 * column's in one stack so the band keeps one height, beside the ring.
 */
const band = (shown: string, compact: boolean): VNode => (
  <div class={PARTS({ compact }).band()}>
    <Stack class={PARTS().names()} shown={shown}>
      {{
        default: () => catalog.COLUMNS.map(column => (
          <p class={PARTS().name()} key={column.name}>
            <code class={PARTS().column()}>{column.name}</code>
            <span class={PARTS().from()}>
              {column.places.map(place => (
                <span class={PARTS().place()}>
                  {iconed(place.icon, { icon: PARTS().glyph(), lights: PARTS().lights() })}{place.short}
                </span>
              ))}
            </span>
          </p>
        ))
      }}
    </Stack>
    {ring(shown)}
  </div>
)

/**
 * The line a screen reader hears naming the gauge a reader holds.
 */
const heard = (inspection: Inspection): VNode => (
  <p aria-live='polite' class='visually-hidden'>{inspection.pinned.value ? `${catalog.placeOf(inspection.pinned.value)} held` : ''}</p>
)

/**
 * The chart in its frame, `height` tall and as wide as the frame measures,
 * holding `sea` over its water.
 */
const plate = (inspection: Inspection, frame: Ref<HTMLElement | undefined>, width: number, height: number, sea: VNode[]): VNode => (
  <div class={PARTS().frame()} ref={frame}>
    <ColumnChart
      column={inspection.shown.value}
      focus={inspection.gauge.value}
      height={height}
      lit={inspection.lit.value}
      onPin={(station: string | null) => { inspection.pinned.value = station }}
      onPoint={(station: string | null) => { inspection.pointed.value = station }}
      pinned={inspection.pinned.value}
      width={width || CATALOG.chart.full}
    >
      {{ default: () => sea }}
    </ColumnChart>
  </div>
)

/**
 * How many gauges hold a value in the column `name`, as a ring of every gauge
 * in the order the coast runs, each in the hue of what it holds, around the
 * count, which a screen reader reads as one picture named by the count.
 */
function ring(name: string): VNode {
  const { values } = catalog.valuesOf(name)
  const held       = catalog.heldBy(name)
  return (
    <p aria-label={`${held} of the ${catalog.GAUGES} gauges hold a value`} class={PARTS().count()} role='img'>
      <span aria-hidden='true' class={PARTS().words()}>Gauges with<br />a value</span>
      <span aria-hidden='true' class={PARTS().ring()}>
        <svg class={PARTS().rings()} viewBox={`0 0 ${CATALOG.ring.size} ${CATALOG.ring.size}`}>
          {catalog.ALONG.map((station, index) => {
            const one = values[catalog.indexAt(station, name)]!
            return <path class={PARTS({ hollow: one.value === null }).arc()} d={arc(index)} style={{ '--tm-hue': one.hue }} />
          })}
        </svg>
        <b class={PARTS().number()}>{String(held)}</b>
      </span>
    </p>
  )
}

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
    const parts                   = PARTS({ compact })

    return () => compact
      ? (
        <div class={parts.card()} style={{ '--tm-card-hue': 'var(--tm-toronto-shown)' }}>
          {band(inspection.shown.value, compact)}
          <div class={parts.body()}>
            {plate(inspection, frame, width.value, CATALOG.chart.compact, [])}
            <div class={PARTS().aside()}>{bar(inspection, true)}{key(inspection, focus.value, true)}{foot(inspection, true)}</div>
          </div>
          {heard(inspection)}
        </div>
      )
      : (
        <div class={parts.card()} style={{ '--tm-card-hue': 'var(--tm-toronto-shown)' }}>
          {band(inspection.shown.value, compact)}
          <div class={parts.body()}>
            <Stack class={PARTS().says()} shown={inspection.shown.value}>
              {{ default: () => catalog.COLUMNS.map(column => <p class={PARTS().lead()} key={column.name}>{`${column.holds}.`}</p>) }}
            </Stack>
            {plate(inspection, frame, width.value, narrow.value ? CATALOG.chart.narrow : CATALOG.chart.wide, [
              <div class={PARTS().sea()}>{bar(inspection, false)}{key(inspection, focus.value, false)}</div>
            ])}
            {along(inspection, focus.value)}
          </div>
          {foot(inspection, false)}
          {heard(inspection)}
        </div>
      )
  }
})
