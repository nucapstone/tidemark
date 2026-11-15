import { type Named, Reach, WORDS, markKey } from '@tidemark/kit/chrome'
import { PAUSES, fixed }                     from '@tidemark/kit/drawing'
import { refDebounced }                      from '@vueuse/core'
import { type VNode, defineComponent, ref }  from 'vue'

import { DUE, FATE_TOTALS, FATED, FATES, type Fate, type Fated, ZONE } from '../../../lib/shared/findings/coverage.ts'
import { namedApart }                                                  from '../../../lib/shared/schedule/reach.ts'
import { LOOK, sketched, useColumn }                                   from '../../shared/drawn.tsx'
import { FATED_AS, cardsOf, counted }                                  from './blocks.tsx'
import { Swap, figureOf, paused, pickOf, tableOf }                             from './figure.tsx'
import { PARTS }                                                       from './parts.tsx'

/**
 * The gauges the list beneath holds at most, each in a slot of its own.
 */
const SLOTS = 8
/**
 * The pixels a 16 px book serif letter takes on average.
 */
const SERIF = 8.6

/**
 * A month and its year at the gauges, as `SEP 2026`.
 */
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: ZONE, year: 'numeric' })

/**
 * The gauges the looks of `fate` come from, the most first, at most the
 * list's slots.
 */
const sourcesOf = (fate: Fate): Fated[] => FATED.filter(row => row.fates[fate] > 0)
  .toSorted((one, other) => other.fates[fate] - one.fates[fate]).slice(0, SLOTS)

/**
 * The month of a gauge's first pair, or that it never pairs.
 */
const firstOf = (row: Fated): string => row.first === null ? 'NO PAIR' : MONTH.format(row.first).toUpperCase()

/**
 * The classes the list's words take, the names in the book serif and the
 * counts and months in the mono, each at 16 px, and the motion every mark of
 * a row settles along.
 */
const NAMED   = 'fill-ink font-text text-16'
const NUMERAL = 'fill-ink font-numerals text-16 tabular-nums'
const MONO    = 'font-numerals text-16 uppercase'
const SETTLE  = 'duration-settle ease-glide motion-safe:transition-transform'

/**
 * Draws the list beneath the cards: a dot per gauge on a hairline of its
 * own, a stem in the fate's hue out to the dot and the count beside it, the
 * names flush against the lines' start and, for the looks before a first
 * pair, the month of each first pair at their end, the rows settling top to
 * bottom one deal apart, and a press on a row picking its place's gauge for
 * every figure.
 */
function listOf(fate: Fate, width: number, narrow: boolean): VNode {
  const sources = sourcesOf(fate)
  const firsts  = fate === 'before'
  const names   = narrow ? 14 : 232
  const end     = width - 14 - (firsts && !narrow ? 108 : 0) - 52
  const row     = narrow ? 50 : 34
  const most    = Math.max(1, ...sources.map(one => one.fates[fate]))
  const tall    = 8 + SLOTS * row
  return (
    <svg aria-label={`${FATED_AS[fate].short}, by gauge`} class={LOOK.drawing()} role='list' viewBox={`0 0 ${width} ${tall}`}>
      {Array.from({ length: SLOTS }, (_, index) => {
        const one   = sources[index]
        const share = one ? one.fates[fate] / most : 0
        const y     = 8 + index * row
        const mid   = narrow ? y + 36 : y + row / 2
        const line  = narrow ? y + 18 : mid + 6
        const wait  = { transitionDelay: paused(index * PAUSES.deal) }
        return (
          <g key={index} role='listitem'>
            <Swap svg anchor={narrow ? 'start' : 'end'} class={NAMED} delay={index * PAUSES.deal}
              text={one ? namedApart(one.place, Math.floor((narrow ? width - 28 - (firsts ? 96 : 0) : names - 30) / SERIF)) : '–'}
              x={narrow ? 14 : names - 16} y={line} />
            {firsts ? <Swap svg anchor='end' class={[MONO, 'fill-quiet']} delay={index * PAUSES.deal} text={one ? firstOf(one) : ''} x={width - 14} y={line} /> : null}
            <path class='stroke-rule stroke-1' d={`M${names} ${mid}H${end}`} />
            <rect class={[one ? FATED_AS[fate].fill : 'fill-transparent', 'origin-left transform-fill', SETTLE]} height={3} rx={1.5}
              style={{ ...wait, transform: `scaleX(${fixed(share, 3)})` }} width={end - names} x={names} y={mid - 1.5} />
            <g class={SETTLE} style={{ ...wait, transform: `translateX(${(share * (end - names)).toFixed(2)}px)` }}>
              <circle class={one ? [FATED_AS[fate].fill, 'stroke-raised stroke-2'] : 'fill-transparent'} cx={names} cy={mid} r={7} />
              <text class={NUMERAL} x={names + 14} y={mid + 6}>{one ? counted(one.fates[fate]) : ''}</text>
            </g>
            {one
              ? <g {...pickOf(one.place.station, `${one.place.title}, ${counted(one.fates[fate])} looks`)}>
                  <rect class='fill-transparent' height={row} width={width} x={0} y={y} />
                </g>
              : null}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * Sets the note beneath the list, the fate named in the display serif over
 * its looks and their share of those due, then what became of them, in a
 * slot of fixed height, so pressing another fate never moves the figure.
 */
const noteOf = (fate: Fate, narrow: boolean): VNode => (
  <div aria-live='polite' class='grid content-start gap-4 overflow-hidden border-t border-rule px-14 py-12' data-note style={{ height: `${narrow ? 260 : 170}px` }}>
    <p class='m-0 font-title text-21 leading-28 text-ink'>{FATED_AS[fate].short}</p>
    <p class={[MONO, 'm-0 text-quiet']}>
      {`${counted(FATE_TOTALS[fate])} ${FATE_TOTALS[fate] === 1 ? 'look' : 'looks'} · ${Math.round(FATE_TOTALS[fate] / DUE * 100)}% of those due`}
    </p>
    <p class='m-0 pt-4 text-16/1.5 text-ink'>{`Each square above is ten looks. These ${FATED_AS[fate].says}.`}</p>
  </div>
)

/**
 * The key, one square per fate in its hue in the order the blocks draw them,
 * the longest name cut to fit a narrow figure.
 */
const marksOf = (narrow: boolean): Named[] => FATES.map(fate => ({
  mark : sketched([<rect class={FATED_AS[fate].fill} height={13} rx={2} width={13} x={3.5} y={3.5} />]),
  name : narrow && fate === 'before' ? 'Before the first pair' : FATED_AS[fate].short
}))

/**
 * Sets every look's fate as a table, then each gauge's looks by fate beside
 * the month of its first pair.
 */
const tabled = (): VNode[] => [
  ...tableOf(['Fate', 'Looks', 'Share of looks due'], FATES.map(fate => [
    FATED_AS[fate].short, counted(FATE_TOTALS[fate]), `${(FATE_TOTALS[fate] / DUE * 100).toFixed(1)}%`
  ])),
  ...tableOf(['Gauge', ...FATES.map(fate => FATED_AS[fate].short), 'First pair'], FATED.map(row => [row.place.title].concat(
    FATES.map(fate => counted(row.fates[fate])), row.first === null ? 'None' : MONTH.format(row.first)
  )))
]

/**
 * Coverage's figure of where the looks due at the gauges go: a square for
 * every ten looks in three cards, those reaching the comparison, those lost
 * at the gauge, and those lost at SWOT, each fate a block labeled with its
 * count under the share kept and the key. Pointing at a block or pressing it
 * sets its fate in the list beneath, a dot per gauge its looks come from on
 * a stem in the fate's hue, over a note naming the fate.
 */
export const LooksKept = defineComponent({
  name  : 'LooksKept',
  slots : WORDS,

  setup(_, { slots }) {
    const column = useColumn()
    const reach  = new Reach<Fate>(ref('before'))
    const rested = refDebounced(reach.pointing, PAUSES.hold)
    return (): VNode => {
      const [narrow, width] = [column.narrow.value, Math.max(column.across.value - 2, 300)]
      const cell   = narrow ? 9 : 11
      const grid   = { cell, gutter: narrow ? 14 : 24, narrow, pitch: cell + 2, shown: reach.shown.value, width }
      const cards  = cardsOf(grid, reach)
      const listed = rested.value ?? reach.picked.value
      return (
        <div>
          {slots.default?.()}
          {figureOf(column, 'looks', [
            <div class='grid gap-8' data-headline>
              <p class='m-0 flex min-w-0 items-baseline gap-12'>
                <span class='font-title text-32/1 text-ink tabular-nums'>{`${Math.round(FATE_TOTALS.kept / DUE * 100)}%`}</span>
                <span class='text-15/1.4 text-quiet'>
                  {`of the ${counted(DUE)} looks due at the gauges pair on a pass the screen keeps, ${counted(FATE_TOTALS.kept)} looks in all, where a look is one satellite pass over a gauge in one cycle.`}
                </span>
              </p>
              <div class='flex justify-end'>{markKey(PARTS.key(), marksOf(narrow))}</div>
            </div>,
            <section class={LOOK.chart()}>
              <svg aria-label='Every ten looks due as a square, by where each was lost' class={LOOK.drawing()} role='group'
                viewBox={`0 0 ${width} ${cards.height}`}>
                {cards.nodes}
              </svg>
              <div class='border-t border-rule'>{listOf(listed, width, narrow)}</div>
              {noteOf(listed, narrow)}
            </section>
          ], tabled)}
        </div>
      )
    }
  }
})
