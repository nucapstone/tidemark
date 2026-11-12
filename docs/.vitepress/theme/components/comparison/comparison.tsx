import { everyValue } from '@tidemark/kit/chrome'
import { type VNode, defineComponent, ref, watch } from 'vue'

import { GAUGES }       from '../../../lib/shared/comparison/gauges.ts'
import { LOOK }         from '../../shared/drawn.tsx'
import { coastOf }      from './coast.tsx'
import { columnsOf, riderOf }      from './columns.tsx'
import { Counted, cm, partOf }     from './parts.tsx'
import { StackedPasses, passFoot } from './passes.tsx'
import { type Take, useTake }      from './picked.ts'

/**
 * The room between two cards, in pixels.
 */
const GAP = 18

/**
 * How many passes the screen keeps at the gauge shown and how widely they
 * scatter, each counting over to the next gauge's.
 */
const passesSaid = (take: Take): VNode => (
  <span>
    <Counted said={value => String(Math.round(value))} value={take.picked.gauge.value.passes} />
    {' kept · MAD '}
    <Counted said={value => cm(value, false)} value={take.picked.gauge.value.mad} />
  </span>
)

/**
 * Every gauge's numbers as a table, nearest zero first.
 */
const table = (): VNode[] => [
  <table>
    <thead>
      <tr>{['Gauge', 'Median', 'MAD', 'Passes'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {GAUGES.toSorted((a, b) => Math.abs(a.median) - Math.abs(b.median)).map(one => (
        <tr>
          <td>{one.label}</td>
          <td>{cm(one.median)}</td>
          <td>{cm(one.mad, false)}</td>
          <td>{one.passes}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * How far SWOT's water surface elevation departs from each gauge's: a card of
 * every gauge's median residual as a column from zero, lowest to highest,
 * under a readout riding over the gauge shown, and beside it beneath, the
 * coast, whose pins pick the gauge, and every pass at that gauge stacked by
 * its residual, one card under the next where the column runs narrow, with
 * every value folded shut beneath.
 */
export const ElevationsCompared = defineComponent({
  name: 'ElevationsCompared',
  setup() {
    const take = useTake()
    const pass = ref<number | null>(null)
    watch(take.picked.shown, () => { pass.value = null })
    return () => {
      const narrow = take.narrow.value
      const full   = take.full.value
      const one    = take.picked.gauge.value
      const half   = narrow ? full : Math.floor((take.across.value - GAP) / 2) - 30
      const tall   = narrow ? Math.round(full * 0.8) : Math.round(half * 0.95)
      const lead   = partOf(narrow ? 'Every median' : 'Every gauge’s median, lowest to highest', null, (
        <div class='grid gap-8'>
          {riderOf(take, full)}
          {columnsOf(take, full)}
        </div>
      ))
      const coast  = partOf('Up: SWOT higher', null, coastOf(take, half, tall, narrow ? 50 : 40, narrow ? 12 : 14), null, true)
      const passes = partOf('Each pass', passesSaid(take),
        <StackedPasses one={one} pass={pass} strip={narrow ? 168 : tall - 40} width={half} />, passFoot(one, pass.value), true)
      return (
        <div class={LOOK.base()} data-visual='comparison' ref={take.box}>
          <div class='grid gap-18'>
            {lead}
            {narrow
              ? [coast, passes]
              : <div class='grid grid-cols-2 items-stretch gap-18'>{coast}{passes}</div>}
          </div>
          {everyValue(table)}
        </div>
      )
    }
  }
})
