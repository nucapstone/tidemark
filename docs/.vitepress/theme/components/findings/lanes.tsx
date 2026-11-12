import { type Named, Reach, WORDS } from '@tidemark/kit/chrome'
import * as svg                    from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref } from 'vue'

import { type Cell, LANES, type Lane, NUMBERS, type Zone } from '../../../lib/shared/findings/coverage.ts'
import { SEARCHED, SWATH }                    from '../../../lib/shared/schedule/schedule.ts'
import { cardOf, figureOf, useFigure }        from '../../shared/cards.tsx'
import { LOOK }                               from '../../shared/drawn.tsx'
import { tableOf }                            from './figure.tsx'
import { GaugeFilter }                        from './filter.tsx'
import type { Roster }                        from './plate.tsx'

/**
 * How far off the track either side the lanes reach, the kilometers each
 * pass's lane takes down the drawing, the room above the first lane, and
 * the room right of the lanes, in pixels.
 */
const REACH = SEARCHED.widest / 1000
const LANE  = 46
const TOP   = 30
const RIGHT = 40
/**
 * The inner and outer edges of each half swath, in kilometers off the track.
 */
const [INNER, OUTER] = [SWATH.inner / 1000, SWATH.outer / 1000]

/**
 * The place the figure opens on, a gauge two passes reach in the gap beneath
 * the satellite, or the first place where none does.
 */
const HOME = (LANES.find(lane => lane.cells.filter(cell => cell.zone === 'gap' && cell.paired > 0).length > 1)
  ?? LANES[0]!).place.station

/**
 * The places the filter's map draws, every place a pass reaches.
 */
const ROSTER: Roster = {
  gauges : LANES.map(({ anchor, place }) => ({
    anchor, name: place.title, station: place.station, where: { latitude: place.latitude, longitude: place.longitude }
  })),
  key: 'lanes'
}

/**
 * The classes each zone's marks take, and the words the key and the detail
 * give it.
 */
const ZONED: Readonly<Record<Zone, { fill: string, key: string, pen: string, said: string, veil: string }>> = {
  edge  : { fill: 'fill-seacaller-shown', key: 'Past the swath’s edge', pen: 'stroke-seacaller-shown', said: 'past the edge', veil: 'veil-seacaller-shown/14' },
  gap   : { fill: 'fill-cashmere-shown', key: 'In the gap beneath', pen: 'stroke-cashmere-shown', said: 'in the gap', veil: 'veil-cashmere-shown/18' },
  swath : { fill: 'fill-toronto-shown', key: 'Under the swath', pen: 'stroke-toronto-shown', said: 'under the swath', veil: 'veil-toronto-shown/12' }
}

/**
 * The bands across the lanes from the far left edge to the far right one.
 */
const BANDS = [
  [-REACH, -OUTER, 'edge'], [-OUTER, -INNER, 'swath'], [-INNER, INNER, 'gap'], [INNER, OUTER, 'swath'], [OUTER, REACH, 'edge']
] as const

/**
 * Every mark the lanes draw, the zones' dots and the hollow ring of a pass
 * reaching a place without a pair, for the key in the figure's head.
 */
const MARKS: readonly Named[] = [
  ...(['swath', 'gap', 'edge'] as const).map(zone => ({
    mark : <span class='tm-mark-key-mark'><svg viewBox='0 0 18 18'><circle class={ZONED[zone].fill} cx='9' cy='9' r='6' /></svg></span>,
    name : ZONED[zone].key
  })),
  {
    mark : <span class='tm-mark-key-mark'><svg viewBox='0 0 18 18'><circle class='fill-none stroke-quiet stroke-1.5' cx='9' cy='9' r='5' /></svg></span>,
    name : 'Reaches it, never pairs'
  }
]

/**
 * The most passes the screen keeps at any place on one pass, which sizes the
 * largest dot.
 */
const WIDEST = Math.max(...LANES.flatMap(lane => lane.cells.map(cell => cell.kept)))

/**
 * One place's dot on one pass's lane, meaning its cell, its key, its radius,
 * its place, and where it stands.
 */
interface Dot { cell: Cell, key: string, lane: Lane, r: number, x: number, y: number }

/**
 * Sizes a dot by the passes the screen keeps, a pass that never pairs as a
 * small ring.
 */
const radiusOf = (cell: Cell): number => cell.paired > 0 ? 2.6 + 3.6 * Math.sqrt(cell.kept / WIDEST) : 3.2

/**
 * Places each dot of pass `number` at its distance off the track, the
 * largest first, nudging each up or down the lane about `middle` until it
 * overlaps none placed before it.
 */
function dotsOf(number: number, x: (km: number) => number, middle: number): Dot[] {
  const placed: Dot[] = []
  const cells = LANES.flatMap(lane => lane.cells.filter(cell => cell.number === number).map(cell => ({ cell, lane })))
    .toSorted((one, other) => other.cell.kept - one.cell.kept)
  for (const { cell, lane } of cells) {
    const [r, cx] = [radiusOf(cell), x(cell.km)]
    const y = svg.range(0, 11, 1)
      .map(step => middle + Math.ceil(step / 2) * (step % 2 ? -1 : 1) * 5)
      .find(at => placed.every(dot => Math.hypot(dot.x - cx, dot.y - at) >= dot.r + r + 1)) ?? middle
    placed.push({ cell, key: `${lane.place.station}:${number}`, lane, r, x: cx, y })
  }
  return placed
}

/**
 * Finds the place a station stands for, the place the figure opens on where
 * none does.
 */
const laneOf = (station: string): Lane => LANES.find(lane => lane.place.station === station) ?? LANES[0]!

/**
 * Joins pass numbers as a sentence names them.
 */
const listed = (numbers: readonly number[]): string =>
  numbers.length < 2 ? numbers.join('') : `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)!}`

/**
 * Writes the line under the name of the place `station` stands at on the
 * filter: how many passes pair there and how many of those the screen keeps.
 */
function captionOf(station: string): string {
  const lane   = laneOf(station)
  const paired = lane.cells.filter(cell => cell.paired > 0).length
  return paired > 0 ? `${paired} ${paired === 1 ? 'pass' : 'passes'}, ${lane.kept} kept` : 'No pass pairs'
}

/**
 * Writes the sentence on a place: each zone it pairs in with its passes and
 * those the screen keeps there, and the passes that reach it without a pair.
 */
function detailOf(lane: Lane): string {
  const zones = (['swath', 'gap', 'edge'] as const).flatMap(zone => {
    const cells = lane.cells.filter(cell => cell.paired > 0 && cell.zone === zone)
    const kept  = cells.reduce((sum, cell) => sum + cell.kept, 0)
    return cells.length > 0 ? [`${ZONED[zone].said} on ${listed(cells.map(cell => cell.number))}, ${kept} kept`] : []
  })
  const never = lane.cells.filter(cell => cell.paired === 0).map(cell => cell.number)
  const lead  = zones.length > 0 ? `Pairs ${zones.join(', and ')}.` : 'No pass pairs here.'
  const rest  = never.length === 0 ? '' : ` ${never.length === 1 ? 'Pass' : 'Passes'} ${listed(never)} ${never.length === 1 ? 'reaches' : 'reach'} it without a pair.`
  return lead + rest
}

/**
 * Lays the lanes out `width` wide: where each kilometer off the track stands,
 * the lanes' left edge, and every pass's dots.
 */
function layOf(width: number, narrow: boolean) {
  const left  = narrow ? 42 : 80
  const x     = (km: number): number => left + (km + REACH) / (2 * REACH) * (width - left - RIGHT)
  const lanes = NUMBERS.map((number, at) => ({ dots: dotsOf(number, x, TOP + (at + 0.5) * LANE), number, y: TOP + at * LANE }))
  return { bottom: TOP + NUMBERS.length * LANE, height: TOP + NUMBERS.length * LANE + 30, lanes, left, x }
}

/**
 * Draws the bands, the nadir, each lane's rule and pass number, and the
 * kilometers at each band's edge.
 */
function groundOf({ bottom, lanes, left, x }: ReturnType<typeof layOf>, width: number, narrow: boolean, mine: string): VNode[] {
  return [
    ...BANDS.map(([from, to, zone]) => <rect class={ZONED[zone].veil} height={bottom - TOP + 4} width={x(to) - x(from)} x={x(from)} y={TOP - 2} />),
    <path class='fill-none stroke-rule stroke-1' d={svg.plumb(x(0), TOP - 6, bottom + 2)} stroke-dasharray='2 3' />,
    <text class={LOOK.label()} text-anchor='middle' x={x(0)} y={TOP - 12}>Nadir</text>,
    ...lanes.map(one => (
      <g>
        <path class='stroke-rule stroke-1' d={svg.level(one.y + LANE, left, width - RIGHT)} />
        <text
          class={['font-numerals text-12', one.dots.some(dot => dot.lane.place.station === mine && dot.cell.paired > 0) ? 'fill-ink' : 'fill-quiet']}
          text-anchor='end' x={left - 10} y={one.y + LANE / 2 + 4}
        >
          {narrow ? one.number : `PASS ${one.number}`}
        </text>
      </g>
    )),
    ...[-OUTER, -INNER, INNER, OUTER].map(km => (
      <text class={LOOK.label()} text-anchor={km === -INNER ? 'end' : km === INNER ? 'start' : 'middle'} x={x(km)} y={bottom + 18}>
        {`${Math.abs(km)} KM`}
      </text>
    ))
  ]
}

/**
 * Draws one dot, a disc where its pass pairs and a ring where it reaches the
 * place without a pair, faint unless its place is the one picked, pressing
 * it picking its place.
 */
const dotOf = (dot: Dot, mine: string, reach: Reach<string>, pick: (station: string) => void): VNode => (
  <g
    {...reach.marks(dot.key)}
    aria-label={`${dot.lane.place.title}, pass ${dot.cell.number}, ${Math.abs(dot.cell.km).toFixed(1)} km off the track, ${ZONED[dot.cell.zone].said}`}
    class='cursor-pointer outline-none focus-visible:[&>circle:first-child]:stroke-link'
    role='button' tabindex={0}
    onClick={() => { pick(dot.lane.place.station) }}
  >
    <circle class='fill-transparent stroke-transparent stroke-2' cx={dot.x} cy={dot.y} r={Math.max(dot.r + 3, 8)} />
    <circle
      class={[
        dot.cell.paired > 0 ? ZONED[dot.cell.zone].fill : ['fill-raised stroke-1.5', ZONED[dot.cell.zone].pen],
        'duration-settle ease-glide motion-safe:transition-opacity', dot.lane.place.station === mine ? '' : 'opacity-40'
      ]}
      cx={dot.x} cy={dot.y} r={dot.r}
    />
  </g>
)

/**
 * Rings each dot of the place picked and writes its distance off the track
 * beside it, the dot reached in the ink.
 */
function ringsOf(dots: readonly Dot[], shown: string, width: number): VNode[] {
  return dots.map(dot => {
    const flip = dot.x > width - RIGHT - 40
    return (
      <g class='pointer-events-none'>
        <circle class={['fill-none stroke-1.5', dot.key === shown ? 'stroke-ink' : 'stroke-quiet']} cx={dot.x} cy={dot.y} r={dot.r + 3} />
        <text
          class='fill-ink font-numerals text-11 tracking-0.1' paint-order='stroke' stroke='var(--tm-raised)' stroke-linejoin='round' stroke-width='3'
          text-anchor={flip ? 'end' : 'start'} x={dot.x + (flip ? -dot.r - 6 : dot.r + 6)} y={dot.y - dot.r - 3}
        >
          {`${Math.abs(dot.cell.km).toFixed(1)} KM`}
        </text>
      </g>
    )
  })
}

/**
 * Sets every pass at every place it reaches as a table, west to east.
 */
const tabled = (): VNode[] => tableOf(
  ['Gauge', 'Pass', 'Off the track', 'Sits', 'Pairs', 'Kept'],
  LANES.flatMap(lane => lane.cells.map(cell => [
    lane.place.title, cell.number, `${cell.km.toFixed(1)} km`, ZONED[cell.zone].said, cell.paired, cell.kept
  ]))
)

/**
 * Coverage's figure of the pass numbers each gauge pairs on: every pass a
 * lane across its swath, each place it reaches a dot at its distance off the
 * track, in the hue of where the place sits and sized by the passes the
 * screen keeps there, under a filter in the figure's head that picks the
 * place on a map of the coast beside the figure's key. Picking a place,
 * there or by pressing its dot, rings its dots on every lane with their
 * distances and writes its passes beneath.
 */
export const PassLanes = defineComponent({
  name  : 'PassLanes',
  slots : WORDS,

  setup(_, { slots }) {
    const figured = useFigure()
    const station = ref(HOME)
    const reach   = new Reach<string>(ref(''))
    const width   = computed(() => Math.max(figured.width(), 270))
    const lay     = computed(() => layOf(width.value, figured.narrow.value))
    const pick    = (chosen: string): void => { station.value = chosen }
    return (): VNode => {
      const [lane, mine, narrow] = [laneOf(station.value), station.value, figured.narrow.value]
      const dots = lay.value.lanes.flatMap(one => one.dots)
      return (
        <div>
          {slots.default?.()}
          {figureOf(figured, 'lanes', [
            <GaugeFilter detailOf={captionOf} home={HOME} marks={MARKS} picked={mine} roster={ROSTER}
              onUpdate:picked={pick} />,
            cardOf('Where each gauge sits across each pass', '', (
              <svg aria-label='Where each gauge sits across each pass, and which pair' class={LOOK.drawing()} role='group'
                viewBox={`0 0 ${width.value} ${lay.value.height}`}>
                {groundOf(lay.value, width.value, narrow, mine)}
                {dots.map(dot => dotOf(dot, mine, reach, pick))}
                {ringsOf(dots.filter(dot => dot.lane.place.station === mine), reach.shown.value, width.value)}
              </svg>
            ), <p aria-live='polite' class={[LOOK.said(), 'border-t border-rule pt-8', narrow ? 'min-h-128' : 'min-h-64']}>{detailOf(lane)}</p>)
          ], tabled)}
        </div>
      )
    }
  }
})
