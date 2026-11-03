import { Grip }                             from '@tidemark/kit/controls'
import { flag }                             from '@tidemark/kit/drawing'
import { tv }                               from 'tailwind-variants/lite'
import { defineComponent, mergeProps, ref } from 'vue'

import { WIDGETS }             from '../../../../lib/shared/identity/schemas.ts'
import { type Role, mockPage } from './mock-page.tsx'

/**
 * The parts of the seam: the light page beneath and the dark one laid over it
 * from the seam on, a hairline down the seam, and a knob on it a reader drags
 * or steps, which grows and rings itself while the pointer rests on the pages,
 * a drag holds it, or the keyboard's focus stands on it, beside each page's
 * name in a bottom corner. A press or a key sweeps the seam along the site's
 * curve, whereas a drag moves it directly.
 */
const PARTS = tv({
  slots: {
    arrow  : 'size-0 border-y-4.5 border-y-transparent',
    edge   : 'tm-caps pointer-events-none absolute bottom-8 rounded-3 bg-elevated px-6 py-2 text-ink',
    handle : 'pointer-events-none absolute inset-y-0 -ml-1 w-2 bg-elevated shadow-parted',
    over   : 'absolute inset-0',
    seam   : 'group/seam relative cursor-ew-resize select-none',

    knob: [
      'absolute top-1/2 z-3 -mt-16 -ml-16 flex size-32 items-center justify-center gap-5 rounded-pill bg-elevated',
      'shadow-knob group-hover/seam:scale-110 group-hover/seam:shadow-knobbed focus-visible:scale-110',
      'focus-visible:shadow-knobbed focus-visible:outline-none'
    ]
  },

  variants: {
    dragging : { true: { knob: 'scale-110 shadow-knobbed' } },

    sweeping: {
      false : { knob: 'motion-safe:transition motion-safe:duration-move' },
      true  : {
        handle : 'motion-safe:transition-all motion-safe:duration-settle',
        knob   : 'motion-safe:transition-all motion-safe:duration-settle',
        over   : 'motion-safe:transition-all motion-safe:duration-settle'
      }
    }
  }
})

/**
 * Where the pointer asks the seam to stand, as the percentage of the way
 * across the pages, or where it already stands on a track the page has not
 * laid out.
 */
function across(at: number, event: PointerEvent, seam: HTMLElement | undefined): number {
  const box = seam?.getBoundingClientRect()
  return box?.width ? (event.clientX - box.left) / box.width * 100 : at
}

/**
 * The page drawn under both schemes at once, the light one beneath and the
 * dark one over it from the seam on, with a grip on the seam a reader drags,
 * presses anywhere on the page to sweep, or steps with the keys, where the
 * marker lies on whatever the role `lit` colors.
 */
export const Seam = defineComponent({
  name  : 'Seam',
  props : { lit: { required: true, type: String } },

  setup(props) {
    const cut  = ref(WIDGETS.roles.seam.at)
    const seam = ref<HTMLElement>()
    const grip = new Grip(cut, {
      fromPointer : event => across(cut.value, event, seam.value),
      label       : 'Seam between the light page and the dark one',
      max         : 100,
      min         : 0,
      pans        : true,
      step        : WIDGETS.roles.seam.step,
      valueText   : at => `${Math.round(at)}% light, ${100 - Math.round(at)}% dark`
    })
    return () => {
      const parts = PARTS({ dragging: grip.dragging.value, sweeping: grip.sweeping.value })
      const at    = `${cut.value}%`
      return (
        <div
          {...mergeProps(grip.track, { class: parts.seam(), ref: seam })}
          data-dragging={flag(grip.dragging.value)}
          data-seam=''
          data-sweeping={flag(grip.sweeping.value)}
        >
          {mockPage(props.lit as Role, 'light')}
          <div class={parts.over()} data-over='' style={{ clipPath: `inset(0 0 0 ${at})` }}>
            {mockPage(props.lit as Role, 'dark')}
          </div>
          <i class={parts.handle()} style={{ left: at }} />
          <span {...mergeProps(grip.slider, { class: parts.knob() })} data-knob='' style={{ left: at }}>
            <i class={[parts.arrow(), 'border-r-5.5 border-r-ink']} />
            <i class={[parts.arrow(), 'border-l-5.5 border-l-ink']} />
          </span>
          <span aria-hidden='true' class={[parts.edge(), 'left-8']}>Light</span>
          <span aria-hidden='true' class={[parts.edge(), 'right-8']}>Dark</span>
        </div>
      )
    }
  }
})
