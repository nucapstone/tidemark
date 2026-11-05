import { Stack }                  from '@tidemark/kit/controls'
import { tv }                     from 'tailwind-variants/lite'
import { type VNode, Transition } from 'vue'

import type { Held } from './drawer.tsx'
import { Placed }    from './pieces.tsx'
import { readout }   from './readout.tsx'

/**
 * The glass's parts: its rows set in as far as each drawer sets its front in,
 * sharing the cabinet's grid through the stack that trades between them, over
 * the visual live at the column's whole width, over the rule the drawers stand
 * under. The visual on the glass fades out and the next fades in, the stage
 * holding its height between them.
 */
const PARTS = tv({
  slots: {
    fadeIn  : 'motion-safe:transition-opacity motion-safe:duration-settle motion-safe:ease-sine',
    fadeOut : 'motion-safe:transition-opacity motion-safe:duration-lead motion-safe:ease-sine',
    glass   : 'col-span-full grid grid-cols-subgrid gap-y-16 border-b-2 border-muted-shown pb-20',
    read    : [
      'col-span-full grid grid-cols-subgrid px-15',
      '*:*:col-span-full *:col-span-full *:*:grid *:grid *:*:grid-cols-subgrid *:grid-cols-subgrid'
    ],
    stage  : 'col-span-full min-w-0 overflow-x-clip *:*:first:mt-0',
    visual : 'col-span-full grid grid-cols-subgrid gap-y-10'
  }
})()

/**
 * The glass: what it names of each visual, every visual's readout laid in one
 * cell so the glass keeps the height of the tallest, over the visual on the
 * glass drawn live, the stage holding its height as one visual fades out and
 * the next fades in.
 */
export function glass(held: Held, stage: () => HTMLElement | null): VNode {
  return (
    <div class={PARTS.glass()}>
      <div aria-live='polite' class={PARTS.read()}>
        <Stack shown={held.lifted.value.key}>
          {{
            default: () => held.reading().visuals.map(visual => (
              <div class={PARTS.visual()} key={visual.key}>{readout(visual, held.reading())}</div>
            ))
          }}
        </Stack>
      </div>
      <div class={PARTS.stage()} data-stage='' ref='stage'>
        <Transition
          enterActiveClass={PARTS.fadeIn()}
          enterFromClass='opacity-0'
          leaveActiveClass={PARTS.fadeOut()}
          leaveToClass='opacity-0'
          mode='out-in'
          onAfterEnter={() => { stage()?.style.removeProperty('min-height') }}
          onBeforeLeave={(leaving: Element) => { stage()?.style.setProperty('min-height', `${(leaving as HTMLElement).offsetHeight}px`) }}
        >
          {{ default: () => <div key={held.lifted.value.key}><Placed visual={held.lifted.value} /></div> }}
        </Transition>
      </div>
    </div>
  )
}
