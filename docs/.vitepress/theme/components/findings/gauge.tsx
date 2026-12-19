import { WORDS }               from '@tidemark/kit/chrome'
import { Choice, ToggleGroup } from '@tidemark/kit/controls'
import { type ComputedRef, type VNode, computed, defineComponent, ref, watch } from 'vue'

import * as found                         from '../../../lib/shared/findings/traces.ts'
import * as figured                       from './figure.tsx'
import * as marks                         from './marks.tsx'
import { type Family, stopOf, useFamily } from './page.ts'
import { passesTable }                    from './pass.tsx'
import { pileChart }                      from './pile.tsx'
import * as timed                         from './times.tsx'

/**
 * Sets the readout of the passes the figure keeps and the screen keeps, their
 * median over how many they are and how widely half of them scatter about it.
 */
function keptReadout({ family, held, one }: marks.Charting): VNode {
  const [kept, whole]   = [found.keptOf(held), found.keptOf(one.passes)]
  if (kept.length === 0) return figured.readout(0, ['No pass kept'], family, 'text-quiet')
  const { mad, median } = found.spreadOf(kept)
  const of              = kept.length < whole.length ? ` of ${whole.length}` : ''
  return figured.readout(
    median,
    [`Median of ${kept.length}${of} passes, half within ±${found.centimeters(mad)}`],
    family
  )
}

/**
 * Sets the line naming the pass picked at the pile's foot.
 */
function pickedFoot({ picked: trace }: marks.Charting): VNode {
  return trace
    ? figured.footOf(
      `${found.dayOf(trace)} · pass ${trace.pass} · ${found.headingOf(trace)}`,
      found.centimeters(trace.residual, { signed: true })
    )
    : figured.footOf('Press a pass on any chart', '')
}

/**
 * Sets a pill that keeps or drops one group of passes in every chart, marked
 * in the group's hue and counting its passes.
 */
const groupChip = (
  chips : ToggleGroup,
  group : number,
  name  : string,
  hue   : marks.Hue,
  count : number,
  on    : boolean,
  lone  : boolean
): VNode => (
  <button
    {...chips.item(String(group), lone)}
    class={
        'inline-flex cursor-pointer items-center gap-6 rounded-12 border border-rule px-12 py-4 caps '
      + 'text-quiet duration-hover focus-visible:focus-ring disabled:cursor-default '
      + 'motion-safe:transition-colors'
    }
  >
    <span
      aria-hidden='true'
      class={[
        'inline-block size-8 rounded-pill duration-hover motion-safe:transition-opacity',
        marks.HUES[hue].spot,
        on ? 'opacity-100' : 'opacity-30'
      ]}
    />
    <span class={on ? marks.HUES[hue].named : ''}>{name}</span>
    <span class='font-numerals tabular-nums'>{count}</span>
  </button>
)

/**
 * Holds the figure's grouping and the groups dropped from it, cleared as the
 * grouping or the gauge changes, beside what every chart reads and the card
 * a pass on the time charts opens.
 */
function useCharting(family: Family): {
  charting : ComputedRef<marks.Charting>
  chips    : ToggleGroup
  choice   : Choice<marks.Grouped>
} {
  const card    = new figured.Facts()
  const key     = ref<marks.Grouped>('none')
  const dropped = ref<readonly number[]>([])
  watch([key, family.station], () => { dropped.value = [] })
  const charting = computed((): marks.Charting => {
    const one      = family.shown.value
    const grouping = marks.groupingOf(one, key.value)
    const keeps    = one.passes.map((_, index) => !dropped.value.includes(grouping.at[index]!))
    const held     = one.passes.filter((_, index) => keeps[index])
    return {
      card,
      family,
      grouping,
      held,
      keeps,
      one,
      picked : one.passes.find(trace => found.keyOf(trace) === family.pass.value),
      reach  : marks.reachOf(one.passes.map(trace => trace.residual - one.usual), 8),
      stop   : stopOf(held.map(found.keyOf))
    }
  })
  const kept = computed<readonly string[]>({
    get : () => charting.value.grouping.names
      .map((_, group) => group)
      .filter(group => !dropped.value.includes(group))
      .map(String),
    set : next => {
      const keep = new Set(next.map(Number))
      dropped.value = charting.value.grouping.names
        .map((_, group) => group)
        .filter(group => !keep.has(group))
    }
  })
  const chips = new ToggleGroup(kept, { multiple: true })
  return { charting, chips, choice: new Choice(key, ['none', 'year', 'way'] as const) }
}

/**
 * Shows one gauge pass by pass, its level and SWOT's height on NAVD 88 at
 * each pass over SWOT less the gauge with the median of each group of passes,
 * and every pass piled by its residual, all three under one band that groups
 * the passes by year or by the way the satellite flew and keeps or drops each
 * group, a pass a reader points at on either time chart opening a card of
 * its numbers, with every pass's numbers folded shut as a table.
 */
export const GaugeGrouped = defineComponent({
  name  : 'GaugeGrouped',
  slots : WORDS,

  setup(_, { slots }) {
    const family = useFamily()
    const { charting, chips: toggles, choice } = useCharting(family)
    return () => {
      const shown = charting.value
      const { card, grouping, held, one } = shown
      const chips = grouping.names.map((name, group) => groupChip(
        toggles, group, name, grouping.hues[group]!, grouping.at.filter(each => each === group).length,
        toggles.pressed(String(group)), grouping.names.length === 1
      ))
      const width = family.full.value
      return (
        <div>
          {slots.default?.()}
          {figured.figureOf(family, 'gauge', [
            figured.head(family, keptReadout(shown)),
            <div class='grid gap-10'>
              {choice.pills('Group the passes', value => marks.GROUPED[value])}
              <div {...toggles.root} aria-label='The groups every chart keeps' class='flex min-h-28 flex-wrap items-center gap-8'>
                {chips}
              </div>
            </div>,
            figured.cardOf('The gauge and SWOT on NAVD 88', 'cm', timed.levelsChart(shown, width)),
            figured.cardOf('SWOT less the gauge', 'cm', timed.residualsChart(shown, width)),
            figured.cardOf(
              grouping.key === 'none' ? 'Every pass, piled' : `Every pass, a row per ${grouping.key}`,
              `${held.length} passes`,
              pileChart(shown, width, grouping.key === 'year' ? 280 : 210),
              pickedFoot(shown)
            )
          ], () => passesTable(one))}
          {card.shown(trace => timed.passCard(trace, shown))}
        </div>
      )
    }
  }
})
