import { WORDS }                     from '@tidemark/kit/chrome'
import * as svg                      from '@tidemark/kit/drawing'
import { useMotion }                 from '@tidemark/kit/motion'
import { usePreferredReducedMotion } from '@vueuse/core'
import { type Ref, type VNode, computed, defineComponent, onUnmounted, ref, watch } from 'vue'

import * as jumps                                from '../../../lib/shared/findings/jumps.ts'
import { cardOf, figureOf, pressing, useFigure } from '../../shared/cards.tsx'
import { PICKING, STATION, pick }                from '../../shared/picks.ts'
import { HUE, INK, tint }                        from './jumpband.tsx'
import { CELLS, UPSIDE, rows, table }            from './jumprows.tsx'

/**
 * The changes in the order the key lists them.
 */
const KEYS: readonly jumps.Key[] = ['l3', 'l2', 'expert', 'sensor']

/**
 * The gauge the figure opens on where the page's gauge has no row, the one
 * holding the farthest jump.
 */
const FIRST = CELLS.toSorted((a, b) => Math.abs(b.applied.jump) - Math.abs(a.applied.jump))[0]!.station

/**
 * Where a gauge's row stands among the rows, top down.
 */
const rankOf = (station: string): number => jumps.ROWS.findIndex(row => row.station === station)

/**
 * Holds `row` where it stands in the window while the band above it closes,
 * scrolling the window by however far the row moves until the rows settle,
 * so the pressed row stays under the pointer.
 */
const keepPlace = (row: Element): void => {
  const topOf = (): number => (row.querySelector('rect') ?? row).getBoundingClientRect().top
  const was   = topOf()
  const until = performance.now() + 480
  const step  = (): void => {
    if (!row.isConnected) return
    const moved = topOf() - was
    if (Math.abs(moved) >= 0.5) window.scrollBy({ behavior: 'instant', top: moved })
    if (performance.now() < until) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/**
 * The key's mark for a change, a hill on its side of the line.
 */
const icon = (key: jumps.Key): VNode => {
  const up   = UPSIDE[key] > 0
  const tall = key === 'expert' ? 6 : 10
  const base = up ? 14 : 4
  const top  = up ? base - tall : base + tall
  return (
    <svg aria-hidden='true' height={18} viewBox='0 0 18 18' width={18}>
      <path d={`M1 ${base} C6 ${base} 6 ${top} 9 ${top} C12 ${top} 12 ${base} 17 ${base} Z`} fill={`color-mix(in srgb, ${HUE[key]} 78%, transparent)`} stroke={HUE[key]} stroke-width={1.2} />
      <path d={svg.level(base, 0, 18)} stroke={INK.ink} stroke-width={1.2} />
    </svg>
  )
}

/**
 * The key in words, a hill's mark before each change's name, pointing at an
 * entry or tabbing to it lighting that change in every row.
 */
const keyed = (lit: Ref<jumps.Key | null>): VNode => (
  <div aria-label='What each hill stands for' class='flex flex-wrap items-center gap-x-18 gap-y-6' role='list'>
    {KEYS.map(key => {
      const on = lit.value === key
      return (
        <span
          data-lit={String(on)}
          class='inline-flex items-center gap-6 rounded-6 px-6 py-3 -mx-6 -my-3 outline-offset-0 motion-safe:transition-colors'
          onBlur={() => { lit.value = null }}
          onFocus={() => { lit.value = key }}
          onPointerenter={() => { lit.value = key }}
          onPointerleave={() => { lit.value = null }}
          role='listitem'
          style={{ background: on ? tint(HUE[key], 22) : 'transparent', outlineColor: HUE[key] }}
          tabindex={0}
        >
          {icon(key)}
          <span class='caps whitespace-nowrap text-quiet'>{jumps.CAUSES.find(cause => cause.key === key)!.name}</span>
        </span>
      )
    })}
  </div>
)

/**
 * The jump SWOT less the gauge makes at each known change, a row for every
 * gauge along the coast holding each change as a hill over its 95% interval,
 * and under the row a reader presses a band setting every change of that
 * gauge on one centimeter axis, the gauge every Findings figure shows held
 * open and a press picking its gauge for every figure, over every jump's
 * numbers folded shut as a table.
 */
export const ChangeJumps = defineComponent({
  name  : 'ChangeJumps',
  slots : WORDS,

  setup(_, { slots }) {
    const figured = useFigure()
    const { paused } = useMotion()
    const preferred  = usePreferredReducedMotion()
    const still      = computed(() => paused.value || preferred.value === 'reduce')
    const open       = ref(jumps.ROWS.some(row => row.station === STATION.value) ? STATION.value : FIRST)
    const over       = ref<string | null>(null)
    const lit        = ref<jumps.Key | null>(null)
    const read       = ref<number | null>(null)
    let timer        = 0
    watch(STATION, station => { if (rankOf(station) >= 0) open.value = station })
    onUnmounted(() => { clearTimeout(timer) })
    const press = (station: string, event: Event): void => {
      if (rankOf(open.value) < rankOf(station)) keepPlace(event.currentTarget as Element)
      open.value = station
      if (station !== jumps.ALL) pick(STATION, station, event)
    }
    const mark = (station: string, label: string): Record<string, unknown> => ({
      ...pressing(open.value === station, label, event => { press(station, event) }),
      'class'          : PICKING,
      'data-part'      : 'row',
      'onBlur'         : () => { over.value = null },
      'onFocus'        : (event: FocusEvent) => { if ((event.currentTarget as Element).matches(':focus-visible')) over.value = station },
      'onPointerenter' : (event: PointerEvent) => { if (event.pointerType !== 'touch') { clearTimeout(timer); over.value = station } },
      'onPointerleave' : (event: PointerEvent) => { if (event.pointerType !== 'touch') { clearTimeout(timer); timer = window.setTimeout(() => { over.value = null }, 90) } },
      ...station === jumps.ALL ? {} : { 'data-station': station }
    })
    return () => {
      const width = figured.width()
      const phone = figured.across.value < 600
      return figureOf(figured, 'jumps', [
        <div>{slots.default?.()}</div>,
        cardOf(phone ? 'Jump by gauge' : 'The jump at each gauge', 'cm, after less before',
          <div class='grid gap-12'>
            <p class='m-0 text-13 text-quiet'>
              Each hill peaks at the jump and its foot spans the 95% interval, solid where it stays clear of 0.
              Press a gauge to open its changes on one centimeter axis, a bar from 0 to each jump and a whisker under it over its interval.
              Point at a change in the key to light it at every gauge.
            </p>
            {keyed(lit)}
            {rows(width, phone, { lit, mark, open: open.value, over: over.value, read, still: still.value })}
          </div>)
      ], table)
    }
  }
})
