import type { Reach } from '@tidemark/kit/chrome'
import type { VNode } from 'vue'

import { DUE, FATE_TOTALS, FATES, type Fate } from '../../../lib/shared/findings/coverage.ts'

/**
 * Each fate's hue, its name in a row of the key and over the note, its
 * block's label on the drawing, and what became of its looks in the note's
 * sentence.
 */
export const FATED_AS: Readonly<Record<Fate, { block: string, fill: string, says: string, short: string }>> = {
  before   : { block: 'BEFORE ANY MATCH', fill: 'fill-cashmere-shown', says: 'came before the gauge’s first pair, which is the first pass whose heights matched one of its readings', short: 'Before the gauge’s first pair' },
  kept     : { block: 'KEPT',             fill: 'fill-celadon-shown',  says: 'paired and kept, so they count in every statistic',                                                       short: 'Kept' },
  missing  : { block: 'MISSING',          fill: 'fill-apricot-shown',  says: 'were due but the fetched SWOT passes lack them',                                                          short: 'SWOT data missing' },
  never    : { block: 'NEVER COMPARED',   fill: 'fill-muted-shown',    says: 'were due at a gauge the comparison never pairs',                                                          short: 'Gauge never compared' },
  screened : { block: 'SET ASIDE',        fill: 'fill-ube-shown',      says: 'paired, then set aside by the screen as outliers',                                                        short: 'Set aside as outliers' },
  unpaired : { block: 'NO PAIR',          fill: 'fill-toronto-shown',  says: 'came after the gauge’s first pair yet found no reading to pair with',                                    short: 'No pair at the gauge' }
}

/**
 * The three cards a look's fate falls in, each its title wide and narrow.
 */
const CARDS = [
  { fates: ['kept', 'screened'],           narrow: 'REACHED', title: 'REACHED THE COMPARISON' },
  { fates: ['before', 'never', 'unpaired'], narrow: 'GAUGE',   title: 'LOST AT THE GAUGE'      },
  { fates: ['missing'],                     narrow: 'SWOT',    title: 'LOST AT SWOT'           }
] as const satisfies readonly { fates: readonly Fate[], narrow: string, title: string }[]

/**
 * The pixels a small capital takes on average, at 11.2 px in the mono,
 * whose advance is 0.6 em, beside its tracking of 0.1 em.
 */
const CAPS = 11.2 * (0.6 + 0.1)
/**
 * The line a block's label takes above its squares, the room left of the
 * drawing's right edge, and the gap between two blocks, in pixels.
 */
const LABEL = 18
const SPARE = 34
const BAND  = 6

/**
 * The squares each fate takes at ten looks a square, each fate's share rounded
 * down and the squares left over handed to the largest remainders, so the
 * squares sum to the rounded whole.
 */
const SQUARES: Readonly<Record<Fate, number>> = (() => {
  const counts = Object.fromEntries(FATES.map(fate => [fate, Math.floor(FATE_TOTALS[fate] / 10)])) as Record<Fate, number>
  const left   = Math.round(DUE / 10) - FATES.reduce((total, fate) => total + counts[fate], 0)
  for (const fate of FATES.toSorted((one, other) => FATE_TOTALS[other] % 10 - FATE_TOTALS[one] % 10).slice(0, left)) counts[fate] += 1
  return counts
})()

/**
 * A count with its thousands set off.
 */
export const counted = (value: number): string => value.toLocaleString('en-US')
/**
 * The geometry the cards share at one width: each square's size and the
 * pitch between squares, the gap between cards, the rows the squares stand
 * in, the fate in view, and the drawing's width.
 */
export interface Grid {
  cell   : number
  gutter : number
  narrow : boolean
  pitch  : number
  shown  : Fate
  width  : number
}

/**
 * The top of every block's squares, under the title and the two lines
 * card one names its counts on.
 */
const TOP = 70

/**
 * Draws one square of `fate`, shrunk at its full fill unless its fate is in
 * view, so every fate keeps its contrast against the plate.
 */
const square = (grid: Grid, fate: Fate, x: number, y: number): VNode => (
  <rect
    class={[FATED_AS[fate].fill, 'origin-center transform-fill duration-settle ease-glide motion-safe:transition-transform', fate === grid.shown ? '' : 'scale-70']}
    height={grid.cell} rx={1.5} width={grid.cell} x={x} y={y}
  />
)

/**
 * The press target over one fate's block, padded to at least 24 px across
 * and down, which shows the fate on a pointer or the focus and holds it on a
 * press.
 */
function hitOf(reach: Reach<Fate>, fate: Fate, [x, y, w, h]: readonly [number, number, number, number]): VNode {
  const [wide, tall] = [Math.max(24, w), Math.max(24, h)]
  return (
    <g
      {...reach.marks(fate)}
      aria-label={`${counted(FATE_TOTALS[fate])} looks ${FATED_AS[fate].says}`}
      class='cursor-pointer outline-none focus-visible:[&>rect]:stroke-link' data-fate={fate} role='button' tabindex={0}
      onKeydown={(event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); reach.picked.value = fate } }}
    >
      <rect class='fill-transparent stroke-transparent stroke-2' height={tall} rx={3} width={wide} x={x - (wide - w) / 2} y={y - (tall - h) / 2} />
    </g>
  )
}

/**
 * Card one's width at `rows`, its squares or its widest words.
 */
const oneWide = (grid: Grid, rows: number): number => Math.max(
  Math.max(2, Math.ceil((SQUARES.kept + SQUARES.screened) / rows)) * grid.pitch - 2,
  `${counted(FATE_TOTALS.screened)} SET ASIDE`.length * CAPS,
  (grid.narrow ? CARDS[0].narrow : CARDS[0].title).length * CAPS + 12
)

/**
 * Lays the cards out: the rows card one stands in, at least six and enough
 * that the bands of cards two and three, stacked beside it, fit its height,
 * and where those bands start and how many squares each row of them holds.
 */
function layOf(grid: Grid) {
  const layout = (rows: number) => {
    const left    = 14 + oneWide(grid, rows) + grid.gutter
    const columns = Math.floor((grid.width - 14 - SPARE - left + 2) / grid.pitch)
    const bands   = CARDS[1].fates.map(fate => Math.ceil(SQUARES[fate] / columns))
    const two     = bands.reduce((total, n) => total + n, 0) * grid.pitch + BAND * (bands.length - 1) + bands.length * LABEL
    const lost    = Math.ceil(SQUARES.missing / columns)
    return { bands, columns, left, lost, rows, stack: TOP + two + 48 + lost * grid.pitch }
  }
  let rows = 6
  while (rows < 60 && (layout(rows).columns < 8 || layout(rows).stack > TOP + rows * grid.pitch)) rows++
  return layout(rows)
}

/**
 * Draws card one, the looks that reached the comparison, a column at a time
 * from the bottom up, under its title and its two counts.
 */
function cardOne(grid: Grid, rows: number, reach: Reach<Fate>): VNode[] {
  const nodes: VNode[] = [
    <text class='caps fill-ink' x={14} y={22}>{grid.narrow ? CARDS[0].narrow : CARDS[0].title}</text>,
    <text class='caps fill-ink' x={14} y={40}>{`${counted(FATE_TOTALS.kept)} KEPT`}</text>,
    <text class='caps fill-quiet' x={14} y={58}>{`${counted(FATE_TOTALS.screened)} SET ASIDE`}</text>
  ]
  let index = 0
  for (const fate of CARDS[0].fates) {
    const from = Math.floor(index / rows)
    for (let n = 0; n < SQUARES[fate]; n++, index++) {
      nodes.push(square(grid, fate, 14 + Math.floor(index / rows) * grid.pitch, TOP + (rows - 1 - index % rows) * grid.pitch))
    }
    const to = Math.floor(Math.max(0, index - 1) / rows)
    nodes.push(hitOf(reach, fate, [14 + from * grid.pitch, TOP, (to - from + 1) * grid.pitch, rows * grid.pitch]))
  }
  return nodes
}

/**
 * Draws the three cards: card one, and beside it cards two and three
 * stacked in one column, each fate a labeled band of whole rows read left to
 * right, card three's band beneath with its squares' foot level with card
 * one's.
 */
export function cardsOf(grid: Grid, reach: Reach<Fate>): { height: number, nodes: VNode[] } {
  const at    = layOf(grid)
  const base  = TOP + at.rows * grid.pitch
  const label = (fate: Fate, y: number): VNode => (
    <text class={['caps', fate === grid.shown ? 'fill-ink' : 'fill-quiet']} x={at.left} y={y}>{`${counted(FATE_TOTALS[fate])} ${FATED_AS[fate].block}`}</text>
  )
  const band  = (fate: Fate, y: number, rows: number): VNode[] => [
    ...Array.from({ length: SQUARES[fate] }, (_, n) => square(grid, fate, at.left + (n % at.columns) * grid.pitch, y + Math.floor(n / at.columns) * grid.pitch)),
    hitOf(reach, fate, [at.left, y, Math.min(SQUARES[fate], at.columns) * grid.pitch, rows * grid.pitch])
  ]
  const nodes = [
    ...cardOne(grid, at.rows, reach),
    <text class='caps fill-ink' x={at.left} y={22}>{grid.narrow ? CARDS[1].narrow : CARDS[1].title}</text>,
    <text class='font-numerals text-12 tabular-nums fill-quiet' x={at.left} y={40}>
      {counted(CARDS[1].fates.reduce((total, fate) => total + FATE_TOTALS[fate], 0))}
    </text>
  ]
  let y = TOP
  CARDS[1].fates.forEach((fate, index) => {
    nodes.push(label(fate, y + 11), ...band(fate, y + LABEL, at.bands[index]!))
    y += LABEL + at.bands[index]! * grid.pitch + BAND
  })
  const lost = base - at.lost * grid.pitch
  nodes.push(
    <text class='caps fill-ink' x={at.left} y={lost - 30}>{grid.narrow ? CARDS[2].narrow : CARDS[2].title}</text>,
    label('missing', lost - 12),
    ...band('missing', lost, at.lost)
  )
  return { height: base + 10, nodes }
}
