import { Reach, WORDS } from '@tidemark/kit/chrome'
import { fixed, fmt }   from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref, useId } from 'vue'

import { CYCLES, type Cycle, SCHEDULED, type State } from '../../../lib/shared/findings/coverage.ts'
import { REPEAT, ZONE }                from '../../../lib/shared/schedule/schedule.ts'
import { cardOf, figureOf, useFigure } from '../../shared/cards.tsx'
import { LOOK }                        from '../../shared/drawn.tsx'
import { pickOf }                      from '../../shared/picks.ts'
import { Swap, tableOf }               from './figure.tsx'

/**
 * The month each column of the calendar opens in, as its label writes it.
 */
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const
/**
 * A day as the card writes one, `Oct 30, 2023`, at the gauges.
 */
const DATE = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: ZONE, year: 'numeric' })
/**
 * The most passes any cycle pairs, which sets the darkest wash.
 */
const MOST = Math.max(...CYCLES.map(one => one.paired))
/**
 * Each year a cycle starts in, and the row and column each cycle takes in it,
 * one column for each repeat of the orbit from the year's first.
 */
const YEARS  = [...new Set(CYCLES.map(one => new Date(one.start).getUTCFullYear()))]
const PLACED = CYCLES.map(one => {
  const year = new Date(one.start).getUTCFullYear()
  return { col: Math.floor((one.start - Date.UTC(year, 0, 1)) / REPEAT), one, row: YEARS.indexOf(year) }
})
const COLUMNS = Math.max(...PLACED.map(each => each.col)) + 1
/**
 * The column each month opens in, a month sharing its column with the one
 * before it left out.
 */
const OPENINGS = MONTHS.map((said, month) => ({ col: Math.floor((Date.UTC(2025, month, 1) - Date.UTC(2025, 0, 1)) / REPEAT), said }))
  .filter((each, at, all) => at === 0 || each.col !== all[at - 1]!.col)
/**
 * Each state a gauge takes in a cycle, as the card's strip draws its dot and
 * names it.
 */
const STATED: Readonly<Record<State, { dot: string, r: number, said: string }>> = {
  blank   : { dot: 'fill-rule', r: 2, said: 'no look due' },
  held    : { dot: 'fill-raised stroke-quiet stroke-1.5', r: 4, said: 'held, no pair' },
  missing : { dot: 'fill-apricot-shown', r: 4.5, said: 'look missing' },
  paired  : { dot: 'fill-toronto-shown', r: 4.5, said: 'paired' }
}

/**
 * Writes the sentence a cell is read out as.
 */
function cycleSaid(one: Cycle): string {
  const paired = `Cycle ${one.cycle}, from ${DATE.format(one.start)}, paired ${one.paired} passes at ${one.stations} gauges`
  if (one.cycle > SCHEDULED) return `${paired}, past the last cycle the schedule dates.`
  if (one.missing === 0) return `${paired}, and the fetched passes hold all ${one.due} looks due.`
  return `${paired}, while ${one.missing} of its ${one.due} looks due were missing.`
}

/**
 * Lays the calendar out `width` wide, each year a row and each cycle a cell,
 * or each year a column where the column runs narrow.
 */
function gridOf(width: number, narrow: boolean) {
  const lead   = narrow ? 34 : 40
  const across = narrow ? YEARS.length : COLUMNS
  const down   = narrow ? COLUMNS : YEARS.length
  const [w, h] = [(width - lead) / across, narrow ? 26 : 60]
  const at = (row: number, col: number): readonly [number, number] =>
    narrow ? [lead + row * w, 20 + col * h] : [lead + col * w, 20 + row * h]
  return { at, h, height: 20 + down * h + 4, lead, w }
}

/**
 * The Apricot hatching the share of a cycle's looks gone missing takes, over
 * a ground of the same hue.
 */
const hatchOf = (id: string): VNode => (
  <defs>
    <pattern height={5} id={id} patternTransform='rotate(45)' patternUnits='userSpaceOnUse' width={5}>
      <rect class='fill-apricot-shown' fill-opacity={0.42} height={5} width={5} />
      <path class='pen-apricot-shown' d='M0 0V5' stroke-width={2.8} />
    </pattern>
  </defs>
)

/**
 * Writes each year and each month opening along the calendar's edges.
 */
function edgesOf({ h, lead, w }: ReturnType<typeof gridOf>, narrow: boolean): VNode[] {
  return [
    ...YEARS.map((year, row) => narrow
      ? <text class={LOOK.label()} text-anchor='middle' x={fmt(lead + (row + 0.5) * w)} y={12}>{year}</text>
      : <text class={LOOK.label()} dominant-baseline='middle' x={0} y={fmt(20 + (row + 0.5) * h)}>{year}</text>),
    ...OPENINGS.map(({ col, said }) => narrow
      ? <text class={LOOK.label()} dominant-baseline='middle' x={0} y={fmt(20 + (col + 0.5) * h)}>{said}</text>
      : <text class={LOOK.label()} x={fmt(lead + col * w + 2)} y={12}>{said}</text>)
  ]
}

/**
 * Draws one cycle's cell at `x`, `y`: washed darker the more passes it pairs,
 * hatched over the share of its looks gone missing, its pairs and its looks
 * missing written over it apart from the cell its label names, pointing at
 * it or pressing it showing its card.
 */
function cellOf(one: Cycle, [x, y]: readonly [number, number], [w, h]: readonly [number, number], narrow: boolean, hatch: string, reach: Reach<number>): VNode[] {
  const lost = one.due > 0 ? one.missing / one.due : 0
  return [
    <g {...reach.marks(one.cycle)} aria-label={cycleSaid(one)} class='cursor-pointer outline-none focus-visible:[&>rect:first-child]:stroke-link'
      data-cycle={one.cycle} role='button' tabindex={0}>
      <rect class='fill-raised stroke-transparent stroke-2' height={fmt(h)} rx={3} width={fmt(w)} x={fmt(x)} y={fmt(y)} />
      <rect class='fill-toronto-shown' fill-opacity={fixed(0.12 + 0.68 * one.paired / MOST, 3)} height={fmt(h)} rx={3} width={fmt(w)} x={fmt(x)} y={fmt(y)} />
      {lost > 0 ? <rect fill={`url(#${hatch})`} height={fmt(Math.max(4, lost * h))} width={fmt(w)} x={fmt(x)} y={fmt(y)} /> : null}
    </g>,
    <g aria-hidden='true' class='pointer-events-none'>
      <text class={LOOK.value()} dominant-baseline='middle' x={fmt(x + 6)} y={fmt(narrow ? y + h / 2 : y + h - 13)}>{one.paired}</text>
      {one.missing > 0
        ? (
          <text class='fill-apricot-text stroke-raised font-numerals text-13 font-600 tabular-nums' dominant-baseline='middle' paint-order='stroke'
            stroke-linejoin='round' stroke-width={3} text-anchor='end' x={fmt(x + w - 5)} y={fmt(narrow ? y + h / 2 : y + 12)}>
            {`−${one.missing}`}
          </text>
        )
        : null}
    </g>
  ]
}

/**
 * Draws the calendar, every cycle a cell under the ring that glides to the
 * one the card shows.
 */
function calendarOf(width: number, narrow: boolean, hatch: string, reach: Reach<number>): VNode {
  const grid   = gridOf(width, narrow)
  const size   = [grid.w - 3, grid.h - 3] as const
  const shown  = PLACED[reach.shown.value - 1]!
  const [x, y] = grid.at(shown.row, shown.col)
  return (
    <svg aria-label='Every cycle of the orbit as a calendar cell, by year' class={LOOK.drawing()} role='group'
      viewBox={`0 0 ${fmt(width)} ${fmt(grid.height)}`}>
      {hatchOf(hatch)}
      {edgesOf(grid, narrow)}
      {PLACED.flatMap(({ col, one, row }) => cellOf(one, grid.at(row, col), size, narrow, hatch, reach))}
      <rect aria-hidden='true' class='pointer-events-none fill-none stroke-ink duration-settle ease-glide motion-safe:transition-transform'
        height={fmt(size[1] + 4)} rx={5} stroke-width={1.8} style={{ transform: `translate(${fmt(x)}px, ${fmt(y)}px)` }}
        width={fmt(size[0] + 4)} x={-2} y={-2} />
    </svg>
  )
}

/**
 * Sets the card's three counts, each a figure over its words: the passes
 * paired, the gauges they pair at, and the looks missing.
 */
function countsOf(one: Cycle): VNode {
  const counts = [
    { figure: String(one.paired), hue: 'text-ink', said: `Paired, ${one.kept} kept` },
    { figure: String(one.stations), hue: 'text-ink', said: 'Gauges' },
    one.cycle > SCHEDULED
      ? { figure: '—', hue: 'text-quiet', said: 'Past the schedule' }
      : { figure: String(one.missing), hue: one.missing > 0 ? 'text-apricot-text' : 'text-ink', said: `Missing of ${one.due}` }
  ]
  return (
    <div class='grid grid-cols-3 gap-8'>
      {counts.map(count => (
        <div class='grid min-w-0 content-start gap-2'>
          <Swap class={['grid font-title text-32/normal tabular-nums', count.hue]} text={count.figure} />
          <Swap class='grid min-h-20 truncate font-text text-13 text-quiet' text={count.said} />
        </div>
      ))}
    </div>
  )
}

/**
 * Sets the card's pass numbers, each washed where it pairs in the cycle and
 * underlined in Apricot where a look due on it went missing.
 */
const numbersOf = (one: Cycle): VNode => (
  <div class='grid gap-6'>
    <span class='caps text-quiet'>Pass numbers</span>
    <div class='grid gap-4' style={{ gridTemplateColumns: `repeat(${one.numbers.length}, minmax(0, 1fr))` }}>
      {one.numbers.map(each => (
        <span
          class={['relative grid h-24 place-items-center overflow-hidden rounded-4 font-numerals text-13 tabular-nums', each.paired ? 'text-ink' : 'text-quiet']}
          title={`Pass ${each.number}: ${each.paired ? 'paired' : 'no pair'}${each.lost ? ', a look on it went missing' : ''}`}
        >
          {each.paired ? <span class='absolute inset-0 bg-toronto-shown/28' /> : null}
          <span class='relative'>{each.number}</span>
          {each.lost ? <span class='absolute inset-x-0 bottom-0 h-4 rounded-2 bg-apricot-shown' /> : null}
        </span>
      ))}
    </div>
  </div>
)

/**
 * Sets every gauge west to east as a dot of its state in the cycle, the
 * gauge a pointer rests on named above the strip, and a press on a dot
 * picking its place's gauge for every figure.
 */
function gaugesOf(one: Cycle, inner: number, gauge: { value: number | null }): VNode {
  const step  = inner / one.gauges.length
  const named = gauge.value === null ? null : one.gauges[gauge.value]
  return (
    <div class='grid gap-6'>
      <span class={['h-18 min-w-0 truncate', named ? 'font-text text-14 text-ink' : 'caps text-quiet']} data-named>
        {named ? `${named.name}: ${STATED[named.state].said}` : 'Gauges, west to east'}
      </span>
      <svg aria-label='Every gauge west to east in this cycle' class='block' height={22} role='group' viewBox={`0 0 ${fmt(inner)} 22`} width='100%'
        onPointerleave={() => { gauge.value = null }}>
        <path class='stroke-rule stroke-1' d={`M0 11H${fmt(inner)}`} />
        {one.gauges.map((each, at) => (
          <g {...pickOf(each.place, `${each.name}, ${STATED[each.state].said}`)} onPointerenter={() => { gauge.value = at }}>
            <rect class='fill-transparent' height={22} width={fmt(step)} x={fmt(at * step)} y={0} />
            {gauge.value === at ? <circle class='fill-none stroke-ink stroke-1.5' cx={fmt((at + 0.5) * step)} cy={11} r={7} /> : null}
            <circle class={STATED[each.state].dot} cx={fmt((at + 0.5) * step)} cy={11} r={STATED[each.state].r} />
          </g>
        ))}
      </svg>
    </div>
  )
}

/**
 * Sets every cycle's counts as a table.
 */
const tabled = (): VNode[] => tableOf(
  ['Cycle', 'Starts', 'Pairs', 'Kept', 'Gauges', 'Looks due', 'Missing'],
  CYCLES.map(one => [
    one.cycle, DATE.format(one.start), one.paired, one.kept, one.stations,
    one.cycle > SCHEDULED ? '—' : one.due, one.cycle > SCHEDULED ? '—' : one.missing
  ])
)

/**
 * Coverage's figure of the looks held through the cycles: every cycle of the
 * orbit a cell of a calendar, a row for each year, washed darker the more
 * passes it pairs and hatched in Apricot over the share of its looks gone
 * missing, over a card in a slot of its own beneath, which follows the cell
 * a pointer rests on and holds the one pressed, naming the cycle's dates, its
 * counts, its pass numbers, and every gauge's part in it.
 */
export const CycleSlots = defineComponent({
  name  : 'CycleSlots',
  slots : WORDS,

  setup(_, { slots }) {
    const figured = useFigure()
    const hatch   = `tm-hatch-${useId()}`
    const reach   = new Reach(ref(CYCLES.findLast(one => one.missing > 0)?.cycle ?? 1))
    const gauge   = ref<number | null>(null)
    const shown   = computed(() => CYCLES[reach.shown.value - 1]!)
    return (): VNode => {
      const [width, one] = [figured.width(), shown.value]
      return (
        <div>
          {slots.default?.()}
          {figureOf(figured, 'cycles', [
            cardOf('Passes paired each cycle', `CYCLE ${one.cycle}`, calendarOf(width, figured.narrow.value, hatch, reach)),
            <section aria-live='polite' class={[LOOK.chart(), 'grid h-272 content-start gap-10 px-14 pt-12 pb-12']} data-slot>
              <div class='grid min-w-0'>
                <Swap class='grid font-title text-21 leading-28 text-ink' text={`Cycle ${one.cycle}`} />
                <Swap class='grid min-w-0 truncate font-text text-13 text-quiet tabular-nums' text={`${DATE.format(one.start)} – ${DATE.format(one.start + REPEAT - 86_400_000)}`} />
              </div>
              {countsOf(one)}
              {numbersOf(one)}
              {gaugesOf(one, width, gauge)}
            </section>
          ], tabled)}
        </div>
      )
    }
  }
})
