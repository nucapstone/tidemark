import { onPressKey }                           from '@tidemark/kit/chrome'
import { type VNode, computed, defineComponent }  from 'vue'

import type { Place } from '../../../../lib/shared/schedule/schedule.ts'
import { useColumn } from '../../../shared/drawn.tsx'
import { DOT, Holding } from './holding.ts'
import { flagged, foot, PARTS } from './parts.tsx'
import * as net from '../../../../lib/shared/schedule/reach.ts'

const ROW   = 23
const HEAD  = 36
const SPLIT = 26
const EASED = 'motion-safe:transition-colors duration-settle ease-glide'

/**
 * The anchors in a block above the targets, each block from west to east.
 */
const BLOCKS: readonly (readonly [string, readonly Place[]])[] = [
  ['Anchors', [...net.ANCHORS, ...net.RETIRED]],
  ['Targets', net.TARGETS]
]

/** Where the lattice lays its parts at one width. */
interface Lay {
  cell   : number
  heads  : readonly { name: string, y: number }[]
  height : number
  names  : number
  room   : number
  rows   : ReadonlyMap<string, number>
  wide   : boolean
}

/**
 * The layout `width` gives the lattice, `wide` or not: the column the names take, the width
 * of each pass's column, and the height of each block's head and each row.
 */
const layOut = (width: number, wide: boolean): Lay => {
  const names = wide ? 232 : width - 9 * 21 - 20
  const rows  = new Map<string, number>()
  const heads : { name: string, y: number }[] = []
  let y = HEAD
  for (const [name, places] of BLOCKS) {
    heads.push({ name, y: y + SPLIT - 8 })
    y += SPLIT
    for (const place of places) {
      rows.set(place.station, y)
      y += ROW
    }
    y += 6
  }
  const cell = (width - names - (wide ? 24 : 12)) / net.NUMBERS.length
  return { cell, heads, height: y + 4, names, room: Math.floor((names - 30) / 6.1), rows, wide }
}

/**
 * The column of pass `number`, lit where it is held or one of the held
 * place's passes, tinted where it is one step on.
 */
const columnOf = (holding: Holding, { cell, height, names }: Lay, number: number, index: number): VNode => {
  const mine  = holding.pass === number || (holding.reached.value?.passes.includes(number) ?? false)
  const next  = holding.reached.value?.onward.includes(number) ?? false
  const x     = names + (index + 0.5) * cell
  const tight = cell < 24
  return (
    <g
      {...holding.reach.marks(number)}
      aria-label={net.passSaid(number)}
      class='cursor-pointer outline-none'
      onKeydown={onPressKey(() => { holding.reach.picked.value = number })}
      role='button'
      tabindex={0}
    >
      <rect class={[EASED, mine ? 'veil-toronto-shown/18' : next ? 'veil-ube-shown/12' : 'fill-transparent']} height={height - 6} rx='3' width={cell - 2} x={names + index * cell + 1} y='6' />
      <text
        class={['font-numerals text-12', mine ? 'fill-ink font-700' : next ? 'fill-ube-text' : 'fill-quiet']}
        dominant-baseline={tight ? 'central' : undefined}
        text-anchor='middle'
        transform={tight ? `rotate(-90 ${x} 20)` : undefined}
        x={x}
        y={tight ? 20 : 26}
      >
        {number}
      </text>
    </g>
  )
}

/**
 * The row of `place`, its name and a dot in each pass's column covering it,
 * lit where it is held or reached from the place held.
 */
const rowOf = (holding: Holding, { cell, names, room, rows }: Lay, place: Place): VNode => {
  const now  = holding.reached.value
  const y    = rows.get(place.station)!
  const held = place === now?.place
  const near = now?.near.some(tie => tie.anchor === place) ?? false
  const far  = now?.far.some(route => route.anchor === place) ?? false
  const on   = held || near || far || (holding.pass !== null && place.numbers.includes(holding.pass))
  const tone = held ? 'fill-apricot-text' : near || far ? 'fill-celadon-text' : on || place.kind === 'target' ? 'fill-ink' : 'fill-quiet'
  return (
    <g
      {...holding.reach.marks(place.station)}
      aria-label={`${place.name}. ${net.said(net.reachedOf(place))}`}
      class='cursor-pointer outline-none'
      onKeydown={onPressKey(() => { holding.reach.picked.value = place.station })}
      role='button'
      tabindex={0}
    >
      <rect class={[EASED, held ? 'veil-apricot-shown/18' : 'fill-transparent']} height={ROW - 1} rx='3' width={names + net.NUMBERS.length * cell - 6} x='6' y={y + 0.5} />
      <text class={['font-text text-12.5', tone, held || near ? 'font-600' : '']} x='28' y={y + 15.5}>{net.named(place, room)}</text>
      {place.numbers.length === 1 ? flagged(12, y + 11) : null}
      {net.NUMBERS.map((number, index) => {
        if (!place.numbers.includes(number)) return null
        const state = holding.dotOf(place, number)
        const big   = state === 'anchor' || state === 'held' || state === 'far'
        return (
          <circle
            class={[DOT[state], EASED, place.kind === 'retired' ? 'opacity-40' : '']}
            cx={names + (index + 0.5) * cell}
            cy={y + 11}
            r={big ? 6 : state === 'rest' ? 3.2 : 4.4}
          />
        )
      })}
    </g>
  )
}

/**
 * The covering pass numbers against the places they cover. Holding a place
 * lights its row and its passes' columns, then the anchors in those columns,
 * then the anchors one shared pass away, and holding a pass lights its column.
 */
export const AnchorLattice = defineComponent({
  name: 'AnchorLattice',

  setup() {
    const { across, box, narrow } = useColumn()
    const width   = computed(() => Math.max(across.value, 300))
    const holding = new Holding()
    const lay     = computed(() => layOut(width.value, !narrow.value))

    return (): VNode => {
      const { height, heads, wide } = lay.value
      const [name, says] = holding.words
      return (
        <figure class={[PARTS.base(), 'm-0']} ref={box}>
          <svg aria-label='Pass numbers set against the places each covers' class={PARTS.plate()} height={height} role='group' viewBox={`0 0 ${width.value} ${height}`} width={width.value}>
            {net.NUMBERS.map((number, index) => columnOf(holding, lay.value, number, index))}
            {heads.map(head => <text class='caps fill-quiet' x='14' y={head.y}>{head.name}</text>)}
            {BLOCKS.flatMap(([, places]) => places.map(place => rowOf(holding, lay.value, place)))}
          </svg>
          {foot(name, says, wide ? 'h-96' : 'h-140')}
        </figure>
      )
    }
  }
})
