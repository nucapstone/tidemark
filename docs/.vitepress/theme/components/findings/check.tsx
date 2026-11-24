import { WORDS, everyValue } from '@tidemark/kit/chrome'
import { tv }                from 'tailwind-variants/lite'
import { defineComponent }   from 'vue'

import { LOOK }         from '../../shared/drawn.tsx'
import { useReading }   from './reading.ts'
import { Narrow, Wide } from './station.tsx'
import { CHIP }         from './tidal.tsx'

/**
 * The figure's parts.
 */
const PARTS = tv({
  slots: {
    chips : 'flex flex-wrap items-center gap-6',
    disc  : 'size-12 fill-none stroke-current stroke-1.25',
    head  : 'flex min-h-28 min-w-0 flex-wrap items-center justify-between gap-x-12 gap-y-6',
    plate : 'grid min-w-0 grid-cols-1 content-start gap-12 px-14 py-12',
    title : 'm-0 min-w-0 caps text-quiet'
  }
})()

/**
 * The tide at the station picked as the fit's five constituents and NOAA's
 * raise it, a dial for each constituent over a recorder drawing the tide they
 * sum to, beside the six stations along the coast, each holding the most the
 * fit's tide ever stands from NOAA's there, over every value folded shut as a
 * table.
 */
export const NoaaCheck = defineComponent({
  name  : 'NoaaCheck',
  slots : WORDS,

  setup(_, { slots }) {
    const reading       = useReading()
    const { box, tier } = reading
    return () => (
      <div class={LOOK.base()} data-visual='tide-check' ref={box}>
        <div class={[LOOK.plate(), PARTS.plate()]}>
          <div class={PARTS.head()}>
            <p class={PARTS.title()}>The tide, each wave in its own color from dial to pen</p>
            <span class={PARTS.chips()}>
              <span class={CHIP({ tone: 'ink' })}>cm · mm</span>
              <span class={CHIP({ tone: 'quiet' })}>
                <svg aria-hidden='true' class={PARTS.disc()} viewBox='0 0 12 12'>
                  <circle cx={6} cy={6} r={5} />
                </svg>
                Largest miss, mm
              </span>
            </span>
          </div>
          {tier.value === 'phone' ? <Narrow reading={reading} /> : <Wide reading={reading} />}
        </div>
        {everyValue(slots.default)}
      </div>
    )
  }
})
