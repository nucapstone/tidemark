import { type Named, Reach, WORDS, markKey } from '@tidemark/kit/chrome'
import { PAUSES, fmt }                      from '@tidemark/kit/drawing'
import { refDebounced }                     from '@vueuse/core'
import { type VNode, computed, defineComponent } from 'vue'

import { cardOf, figureOf, useFigure }                                       from '../../shared/cards.tsx'
import { LOOK }                                                              from '../../shared/drawn.tsx'
import { Swap, at }                                                          from './figure.tsx'
import { STATION, pickOf }                                                   from './page.ts'
import { PARTS }                                                             from './parts.tsx'
import { HEADLINE, type Ringed, SLOTS, labelOf, nearestOf, ringsOf, tabled, verdictOf } from './ringed.tsx'

/**
 * The room the halo about a lit gauge and the ring about the picked one keep
 * outside its ring, in pixels.
 */
const HALO = 4

/**
 * The classes each part of a gauge takes: its ring, the spread of its
 * residuals, in Toronto's pen, the screen's move a disc in Toronto inside it,
 * a move that rounds to nothing a speck of the ink, and the uncertainty of
 * its NAVD 88 offset a disc in Apricot under both.
 */
const DRAWN = {
  datum : 'veil-apricot-shown/30 pen-apricot-shown stroke-1.5',
  move  : 'fill-toronto-shown',
  none  : 'fill-ink',
  ring  : 'fill-none pen-toronto-shown stroke-1.5'
} as const
/**
 * The classes of a mark that fades along the site's settle, faint while
 * another gauge is lit.
 */
const FADING = 'duration-settle ease-glide motion-safe:transition-opacity'

/**
 * The marks the key names, each drawn as the map draws it.
 */
const MARKS: readonly Named[] = ([['ring', 6.5, 'Spread of its passes'], ['move', 4.5, 'Screen’s move'], ['datum', 6.5, 'Datum’s uncertainty']] as const)
  .map(([part, r, name]) => ({
    mark : <span class='tm-mark-key-mark'><svg viewBox='0 0 18 18'><circle class={DRAWN[part]} cx='9' cy='9' r={r} /></svg></span>,
    name
  }))

/**
 * Sets the readout beneath the map in a slot of fixed height, the gauge's
 * name, its spread, its move, and its datum, and the sentence comparing
 * them, each part one deal after the one before.
 */
const readoutOf = (one: Ringed, narrow: boolean): VNode => (
  <div aria-live='polite' class='grid content-start gap-8 overflow-hidden border-t border-rule pt-10' data-readout
    style={{ height: `${narrow ? 236 : 152}px` }}>
    <Swap wrap class='font-title text-21 leading-28 text-ink' text={one.moved.name} />
    <div class='grid grid-cols-3 gap-12'>
      {SLOTS.map(([name, valued], index) => (
        <div class='grid min-w-0 gap-2'>
          <span class='caps text-quiet'>{name}</span>
          <Swap class='font-numerals text-15 text-ink uppercase' delay={(index + 1) * PAUSES.deal} text={valued(one.moved)} />
        </div>
      ))}
    </div>
    <Swap wrap class={LOOK.said()} delay={(SLOTS.length + 1) * PAUSES.deal} text={verdictOf(one)} />
  </div>
)

/**
 * Draws one gauge's ring and move as a button a press, Enter, or the space
 * bar picks for every figure, and which the focus lights.
 */
const gaugeOf = (one: Ringed, faint: boolean, reach: Reach<string>): VNode => (
  <g {...pickOf(one.moved.station, labelOf(one))} class={['outline-none', FADING, faint ? 'opacity-35' : '']} data-part='gauge'
    onBlur={reach.release} onFocus={() => { reach.hold(one.moved.station) }}>
    <circle class={DRAWN.ring} cx={fmt(one.spot.x)} cy={fmt(one.spot.y)} r={fmt(one.ring)} />
    <circle class={one.still ? DRAWN.none : DRAWN.move} cx={fmt(one.spot.x)} cy={fmt(one.spot.y)} r={fmt(one.dot)} />
  </g>
)

/**
 * Draws each datum the catalog measures as a disc under every ring, with
 * its size written over the water east of each one reaching past its ring,
 * or west of it where the plate's edge leaves no room.
 */
const datumsOf = (rings: readonly Ringed[], faint: (one: Ringed) => boolean, width: number): VNode[] =>
  rings.filter(one => one.moved.datum !== null).map(one => {
    const east = one.spot.x + one.datum + 120 < width
    const x    = east ? one.spot.x + one.datum + 6 : one.spot.x - one.datum - 6
    return (
      <g class={[FADING, faint(one) ? 'opacity-35' : '']} data-datum={one.moved.station}>
        <circle class={DRAWN.datum} cx={fmt(one.spot.x)} cy={fmt(one.spot.y)} r={fmt(one.datum)} />
        {one.past
          ? (
            <text class='pointer-events-none fill-apricot-text font-numerals text-11 tracking-0.1 uppercase' paint-order='stroke'
              stroke='var(--tm-raised)' stroke-linejoin='round' stroke-width='3' dominant-baseline='middle' text-anchor={east ? 'start' : 'end'} x={fmt(x)} y={fmt(one.spot.y)}>
              {`Datum ±${Math.round(one.moved.datum!)} cm`}
            </text>
          )
          : null}
      </g>
    )
  })

/**
 * What the map reads: its size, its gauges and shore, the gauge lit, the
 * one shown, the one picked, and the reach a pointer or the focus moves.
 */
interface Mapped {
  height : number
  laid   : ReturnType<typeof ringsOf>
  lit    : string | null
  picked : Ringed | undefined
  reach  : Reach<string>
  shown  : Ringed
  width  : number
}

/**
 * Binds the map's pointer: a pointer over the map lights the gauge nearest
 * it, measuring the map's box once on the way in, and a press picks it.
 */
function pointedOf({ laid: { rings }, reach, width }: Mapped) {
  const held = { box: null as DOMRect | null }
  const near = (event: MouseEvent): Ringed | null =>
    nearestOf(rings, event, held.box ??= (event.currentTarget as SVGElement).getBoundingClientRect(), width)
  return {
    onClick        : (event: MouseEvent): void => { const one = near(event); if (one) STATION.value = one.moved.station },
    onPointerleave : (): void => { held.box = null; reach.release() },
    onPointermove  : (event: PointerEvent): void => {
      const one = near(event)
      if (one) reach.hold(one.moved.station)
      else if (reach.pointing.value) reach.release()
    }
  }
}

/**
 * Draws the map: the coast, every datum's disc, every gauge's ring and move,
 * the picked gauge ringed in the ink, and a halo gliding to the gauge lit.
 */
const mapOf = (mapped: Mapped): VNode => {
  const { height, laid: { inset, rings, shore }, lit, picked, reach, shown, width } = mapped
  const faint = (one: Ringed): boolean => lit !== null && one !== shown
  return (
    <svg aria-label='The gauges along the Maine coast, each with its spread, its screen move, and its datum’s uncertainty as discs'
      class={[LOOK.drawing(), 'touch-pan-y overflow-hidden rounded-6 border border-rule', lit ? 'cursor-pointer' : '']}
      role='group' viewBox={`0 0 ${width} ${height}`} {...pointedOf(mapped)}>
      <rect class='raised-fill-toronto-shown/14' height={height} width={width} />
      <path class='raised-fill-ink/7 raised-stroke-ink/38 stroke-0.75' d={shore} fill-rule='evenodd' transform={inset} />
      {datumsOf(rings, faint, width)}
      {rings.map(one => gaugeOf(one, faint(one), reach))}
      {picked
        ? <circle class='pointer-events-none fill-none stroke-ink stroke-2' cx={fmt(picked.spot.x)} cy={fmt(picked.spot.y)} data-picked r={fmt(picked.ring + HALO)} />
        : null}
      <circle class='pointer-events-none fill-none stroke-link stroke-2 duration-settle ease-glide motion-safe:transition-[transform,opacity]' data-halo r='1'
        style={{ opacity: lit === null ? 0 : 1, transform: at(shown.spot.x, shown.spot.y, shown.ring + HALO) }} vector-effect='non-scaling-stroke' />
    </svg>
  )
}

/**
 * The findings figure of what the screens and the anchors change: every
 * gauge holding a pass on the coast, the spread of its residuals as a ring,
 * the screen's move of their median as a disc inside it, and the uncertainty
 * of an anchor's NAVD 88 offset as a disc in Apricot beneath, each disc's
 * area in proportion to its centimeters. Pointing at a gauge or resting the
 * focus on it lights it after the hold pause and sets its numbers in the
 * readout beneath one part after another, and pressing it picks it for
 * every figure following the page's filter.
 */
export const SpreadRings = defineComponent({
  name  : 'SpreadRings',
  slots : WORDS,

  setup(_, { slots }) {
    const figured = useFigure()
    const reach   = new Reach<string>(STATION)
    const rested  = refDebounced(reach.pointing, PAUSES.hold)
    const width   = computed(() => Math.max(figured.width(), 270))
    const height  = computed(() => Math.round(width.value * (figured.narrow.value ? 0.9 : 0.64)))
    const laid    = computed(() => ringsOf(width.value, height.value, width.value / (figured.narrow.value ? 90 : 120)))
    return (): VNode => {
      const { rings } = laid.value
      const lit    = rested.value
      const shown  = rings.find(one => one.moved.station === (lit ?? STATION.value)) ?? rings[0]!
      const picked = rings.find(one => one.moved.station === STATION.value)
      const mapped = { height: height.value, laid: laid.value, lit, picked, reach, shown, width: width.value }
      return (
        <div>
          {slots.default?.()}
          {figureOf(figured, 'rings', [
            <div class='grid gap-8' data-headline>
              <p class='m-0 flex min-w-0 items-baseline gap-12'>
                <span class='shrink-0 font-title text-32/1 text-ink tabular-nums'>{HEADLINE[0]}</span>
                <span class='text-15/1.4 text-quiet'>{HEADLINE[1]}</span>
              </p>
              <div class='flex justify-end'>{markKey(PARTS.key(), MARKS)}</div>
            </div>,
            cardOf('Spread, move, and datum', 'Area ∝ cm', mapOf(mapped), readoutOf(shown, figured.narrow.value))
          ], tabled)}
        </div>
      )
    }
  }
})
