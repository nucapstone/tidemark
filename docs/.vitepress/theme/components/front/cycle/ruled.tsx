import { fmt }             from '@tidemark/kit/drawing'
import { tv }              from 'tailwind-variants/lite'
import type { Ref, VNode } from 'vue'

import type { Moment } from '../../../../lib/shared/front/cycle/frame.ts'
import type { Live }   from '../../../../lib/shared/front/cycle/live.ts'
import type { Ruler }  from '../../../../lib/shared/front/cycle/ruler.ts'
import type { Stood }  from '../../../../lib/shared/front/cycle/stood.ts'

/**
 * The parts beneath and across the widget, its ruler, and the sheet over the
 * plate and the ruler, beneath the card, that the lines from one to the other
 * run across, which takes no pointer and stands on a layer of its own.
 */
const PARTS = tv({
  slots: {
    ruler  : 'block w-full overflow-visible',
    traces : 'pointer-events-none absolute inset-0 z-1 size-full overflow-visible will-change-transform'
  }
})

/**
 * The cycle's ruler at `moment`, each pin and burst kept from frame to frame, the
 * rule set once, and the craft carried along it by a transform. A reader hears
 * how the `days`-day cycle reads in place of it.
 */
export function ruling(at: Ruler, moment: Moment, days: number, held: Ref<SVGSVGElement | undefined>): VNode {
  const running = moment.pointed ? undefined : moment.cycle
  return (
    <svg
      aria-label={`The ${days}-day cycle, each pass on the day it flies, north above the line and south below`}
      class={PARTS().ruler()}
      height={at.box[3]}
      ref={held}
      role='img'
      viewBox={at.box.join(' ')}
    >
      <g {...at.held}>
        <g innerHTML={at.rule} />
        {at.pins(moment).map(({ dot, group, number, stem, word }) => (
          <g {...group} key={number}>
            <path {...stem} />
            <circle {...dot} />
            <text {...word}>{number}</text>
          </g>
        ))}
        {running && at.bursts(running).map(burst => <circle {...burst} />)}
        {running && <g innerHTML={at.craft(running)} transform={`translate(${fmt(at.x(running.time))} 0)`} />}
      </g>
    </svg>
  )
}

/**
 * The lines running from the ruler's pins to the plate's rings at this moment,
 * once the page has laid out where the widget's parts stand.
 */
export const running = (live: Live, at: Ruler, stood?: Stood): VNode | undefined => stood && (
  <svg aria-hidden='true' class={PARTS().traces()} viewBox={stood.viewBox}>
    {live.traces(at, stood).map(trace => <path {...trace} pathLength={1} />)}
  </svg>
)
