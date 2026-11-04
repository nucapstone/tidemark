import { reaching }      from '@tidemark/kit/chrome'
import { tv }            from 'tailwind-variants/lite'
import type { PropType } from 'vue'
import { computed, defineComponent, onMounted, ref, watch, withKeys, withModifiers } from 'vue'

import { placeOf, siteOf, valuesOf } from '../../../lib/shared/catalog/catalog.ts'
import { CATALOG, type Town }        from '../../../lib/shared/catalog/schemas.ts'
import { CHART }                     from '../../../lib/shared/drawing/schemas.ts'
import { coastChart }                from '../../../lib/shared/gauges/map/coast.ts'
import { STATIONS }                  from '../../../lib/shared/gauges/map/stations.ts'

/**
 * What the chart paints its pins and names its towns by: the column picked,
 * the index of the value the key lights, the gauge a reader holds, the gauge
 * in focus, the plate's width, and how far the plate shrinks the site's pins.
 */
interface Painted {
  column : string
  focus  : string | null
  lit    : number | null
  pinned : string | null
  shrunk : number
  width  : number
}

/**
 * The parts of the chart, the coast map's plate kept at the height it is
 * drawn at while its frame's width is first measured, so the card never moves
 * as the chart redraws to the frame, and each town the chart names, drawn in
 * the small capitals beneath its pins and haloed in the page's ground, the
 * gauge in focus named in the ink a size up and every other town faded.
 */
const PARTS = tv({
  slots: {
    chart : '*:size-full',
    plate : 'relative',

    town: [
      'pointer-events-none fill-quiet stroke-page stroke-3 font-numerals text-10.5 tracking-0.12 uppercase',
      'data-faded:opacity-20 data-focus:fill-ink motion-safe:transition-opacity motion-safe:duration-fade',
      'data-focus:text-12 data-focus:font-600'
    ]
  }
})()

/**
 * Where a town's name stands off its pin on each side, as the shift along each
 * axis, the end of the name it anchors, and the line its letters sit on.
 */
const SIDES: Readonly<Record<Town['side'], readonly [number, number, string, string]>> = {
  east  : [13, 0, 'start', 'central'],
  south : [0, 11, 'middle', 'hanging'],
  west  : [-13, 0, 'end', 'central']
}

/**
 * Names each town and the gauge in focus in the chart beneath every pin, so no
 * name lies over a gauge. The gauge in focus is named further off its pin, as
 * far as the site grows it, and a name that would run past the plate's edge on
 * its own side stands on the other side instead.
 */
function label(plate: HTMLElement, painted: Painted): void {
  const first = plate.querySelector('.tr-gauge')!
  for (const old of plate.querySelectorAll('[data-town]')) old.remove()
  const { focus } = painted
  const towns     = [...CATALOG.towns]
  if (focus && !towns.some(town => siteOf(town.station).includes(focus))) {
    const [x] = seatOf(plate, focus)
    towns.push({ side: x > painted.width * 0.6 ? 'west' : 'east', station: focus, text: placeOf(focus) })
  }
  for (const town of towns) {
    const focusing = siteOf(focus).includes(town.station)
    const away     = (focusing ? CATALOG.chart.away : 1) * painted.shrunk
    const [x, y]   = seatOf(plate, town.station)
    const text     = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    const side     = (named: Town['side']): void => {
      const [dx, dy, anchor, baseline] = SIDES[named]
      text.setAttribute('dominant-baseline', baseline)
      text.setAttribute('text-anchor', anchor)
      text.setAttribute('x', String(x + dx * away))
      text.setAttribute('y', String(y + dy * away))
    }
    text.setAttribute('aria-hidden', 'true')
    text.setAttribute('class', PARTS.town())
    text.dataset.town = ''
    text.setAttribute('paint-order', 'stroke')
    text.setAttribute('stroke-linejoin', 'round')
    text.toggleAttribute('data-faded', focus !== null && !focusing)
    text.toggleAttribute('data-focus', focusing)
    text.textContent = town.text
    side(town.side)
    first.before(text)
    const box = text.getBBox()
    if (town.side !== 'south' && (box.x < 0 || box.x + box.width > painted.width)) side(town.side === 'west' ? 'east' : 'west')
  }
}

/**
 * Fills each pin in the hue of the value the column holds there, ringing a
 * pier whose two gauges hold two values in the second, dimming every pin the
 * lit value leaves out, ringing the pin a reader holds, and growing the gauge
 * in focus as the site grows a gauge whose card is open while every other pin
 * fades. The pins run from west to east, so a pin's place among them is when
 * its hue arrives as a new column's hues sweep along the coast.
 */
function paint(plate: HTMLElement, painted: Painted): void {
  const { values } = valuesOf(painted.column)
  const valueOf    = new Map(values.flatMap((one, index) => one.stations.map(station => [station, { ...one, index }])))
  const holding    = new Set(siteOf(painted.pinned))
  const focused    = new Set(siteOf(painted.focus))
  const pins       = [...plate.querySelectorAll<SVGGElement>('.tr-gauge')]
  pins.forEach((pin, order) => {
    const station = pin.dataset.station!
    const held    = siteOf(station).map(one => valueOf.get(one)!)
    const first   = held.find(one => one.value !== null) ?? held[0]!
    const second  = held.find(one => one.value !== null && one.value !== first.value)
    pin.toggleAttribute('data-held', first.value !== null)
    pin.toggleAttribute('data-split', second !== undefined)
    pin.toggleAttribute('data-dim', painted.lit !== null && !held.some(one => one.index === painted.lit))
    pin.toggleAttribute('data-pinned', holding.has(station))
    pin.toggleAttribute('data-faded', focused.size > 0 && !focused.has(station))
    pin.toggleAttribute('data-open', focused.has(station))
    pin.style.setProperty('--tm-hue', first.hue)
    pin.style.setProperty('--tm-catalog-ring', second?.hue ?? first.hue)
    pin.style.setProperty('--tm-catalog-sweep', String(order / pins.length))
  })
}

/**
 * Where a gauge's pin stands on the plate, read off the seat the chart draws
 * for it.
 */
function seatOf(plate: HTMLElement, station: string): [number, number] {
  const seat = plate.querySelector(`.tr-gauge[data-station="${siteOf(station)[0]}"] .tr-seat`)!
  return [Number(seat.getAttribute('cx')), Number(seat.getAttribute('cy'))]
}

/**
 * The site's own coast chart, the gauge map's plate and pins, drawn at the
 * size the card gives it, with each pin filled in the hue of the value the
 * column holds there and left hollow and broken where the column is empty, as
 * `paint` sets out, and the towns named beneath the pins, as `label` does.
 * Pointing at a pin writes it as `point`, and a press or Enter on one holds it
 * as `pin`, the same pin again letting go.
 */
export const ColumnChart = defineComponent({
  name  : 'ColumnChart',
  props : {
    column : { required: true, type: String },
    height : { required: true, type: Number },
    width  : { required: true, type: Number },
    focus  : { default: null, type: String as PropType<string | null> },
    lit    : { default: null, type: Number as PropType<number | null> },
    pinned : { default: null, type: String as PropType<string | null> }
  },
  emits : ['pin', 'point'],

  setup(props, { emit, slots }) {
    // A plate narrower than the site's keeps the site's pins in proportion, so the gauges around Portland stay apart.
    const shrunk  = computed(() => Math.min(1, props.width / CATALOG.chart.full))
    const chart   = computed(() => {
      const k   = shrunk.value
      const pin = { ...CHART.pin, mark: CHART.pin.mark * k, reach: CHART.pin.reach * k, seat: CHART.pin.seat * k }
      return coastChart(STATIONS, { ...CHART, fanned: CHART.fanned * k, height: props.height, pin, width: props.width })
    })
    const plate   = ref<HTMLElement>()
    const painted = (): Painted => ({ ...props, shrunk: shrunk.value })
    const drawn   = (): void => {
      paint(plate.value!, painted())
      label(plate.value!, painted())
    }

    onMounted(drawn)
    watch(() => [props.column, props.lit, props.pinned, props.focus], () => { paint(plate.value!, painted()) })
    watch(() => props.focus, () => { label(plate.value!, painted()) })
    watch(chart, drawn, { flush: 'post' })

    const point = (event: Event): void => { emit('point', reaching(event.target, 'station')?.dataset.station ?? null) }
    const hold  = (event: Event): void => {
      const station = reaching(event.target, 'station')?.dataset.station
      if (station) emit('pin', siteOf(props.pinned).includes(station) ? null : station)
    }

    return () => (
      <div
        class={PARTS.plate()}
        data-catalog=''
        onClick={hold}
        onFocusin={point}
        onFocusout={() => { emit('point', null) }}
        onKeydown={withKeys(withModifiers(hold, ['prevent']), ['enter', 'space'])}
        onPointerleave={() => { emit('point', null) }}
        onPointermove={point}
      >
        <div class={PARTS.chart()} data-plate='' innerHTML={chart.value} ref={plate} style={{ height: `${props.height}px` }} />
        {slots.default?.()}
      </div>
    )
  }
})
