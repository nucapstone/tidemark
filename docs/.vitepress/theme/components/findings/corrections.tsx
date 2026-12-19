import { everyValue, usePinned } from '@tidemark/kit/chrome'
import { defineComponent, ref } from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'
import { PARTS, barButton, barSpans, barSquares } from './corrections-parts.tsx'
import { section }               from './corrections-rows.tsx'
import { useCorrections, useSeen } from './corrections-state.ts'

/**
 * The corrections widget: a band of bars, one per verdict, pinned beneath the
 * site's own bars as the page scrolls, over each group of corrections as rows
 * a reader opens one at a time, with the page's table folded shut beneath. A
 * press on a bar shows its verdict alone and a press on the verdict shown
 * brings back every verdict.
 */
export const Corrections = defineComponent({
  name: 'Corrections',

  setup(_, { slots }) {
    const held    = useCorrections()
    const band    = ref<HTMLElement>()
    const pin     = usePinned(band)
    const counted = corrections.counts()
    const spans   = barSpans(counted)

    useSeen(held, band)

    return () => {
      const parts   = PARTS({ stuck: pin.stuck.value })
      const resting = held.resting.value
      return (
        <div class={parts.base()} data-corrections=''>
          <div class={parts.band()} ref={band} style={{ top: `${pin.top.value}px` }}>
            <p class={parts.hint()}>
              Press a verdict to show only its corrections, and press the verdict shown to bring back every verdict
            </p>
            <div
              class={parts.chart()}
              style={{ '--tm-count': String(spans.total) }}
            >
              <div {...held.verdicts.root} aria-label='Filter by verdict' class='contents'>
                {corrections.VERDICTS.map((verdict, at) => barButton(held, verdict, counted, at, spans.at[at]!))}
              </div>
              {corrections.VERDICTS.map((verdict, at) => barSquares(held, verdict, at, spans.at[at]!))}
            </div>
            <p aria-live='polite' class={parts.caption()}>
              {resting
                ? `${resting.name}, ${corrections.WORDS[resting.verdict]}`
                : `${held.seen.value.size} corrections in view, outlined above. Press a square to go to it`}
            </p>
          </div>
          <div {...held.sections.root} class='grid gap-16'>
            <div {...held.rows.root} class='grid gap-16'>
              {held.groups.value.map(group => section(held, group))}
            </div>
          </div>
          {everyValue(slots.default)}
        </div>
      )
    }
  }
})
