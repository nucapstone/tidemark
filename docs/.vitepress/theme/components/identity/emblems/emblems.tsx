import { everyValue }                               from '@tidemark/kit/chrome'
import { Choice, Stack }                            from '@tidemark/kit/controls'
import { DURATIONS }                                from '@tidemark/kit/drawing'
import { useElementBounding, useTimeoutFn }         from '@vueuse/core'
import { tv }                                       from 'tailwind-variants/lite'
import type { ComputedRef, Ref, StyleValue, VNode } from 'vue'
import { computed, defineComponent, mergeProps, reactive, ref, shallowRef, watch } from 'vue'

import * as emblems                        from '../../../../lib/shared/identity/emblems.ts'
import { BrowserWindow }                   from './browser.tsx'
import { type Holding, type Path, atRest } from './holding.ts'

/**
 * Where the spotlight stands over the drawing, which it lacks until the held
 * mark is measured, beside whether it follows its mark directly, as it does
 * while the mark grows or shrinks, rather than gliding to it.
 */
interface Spot {
  placed   : ComputedRef<StyleValue | undefined>
  tracking : Ref<boolean>
}

/**
 * The parts of the marks' widget: the stage holding the window, the spotlight
 * ringing the held mark, whose shadow dims the window around it, with the
 * handle on its corner and the size it reads beside it, and the foot beneath,
 * one pill naming each mark and a reset for the held one at the row's far end.
 * Each mark is drawn as its file draws it, dimmed while another is held,
 * ringed in the link's color while it is held, and ringed faintly while the
 * pointer rests on it or on its name, or the focus on its name, and grows or
 * shrinks at once under a drag. A pill lights while the pointer rests on it
 * and rings in the link while its mark is held.
 */
const PARTS = tv({
  slots: {
    base    : 'grid gap-12',
    foot    : 'flex flex-wrap items-center justify-between gap-x-10 gap-y-6',
    names   : 'flex flex-wrap gap-6',
    readout : 'absolute top-beneath right-0 rounded-4 bg-toronto px-7 py-3 font-numerals text-10.24/1 tracking-0.04 whitespace-nowrap text-ground',
    resets  : '*:justify-self-end',
    stage   : 'relative overflow-hidden rounded-10',

    handle: [
      'pointer-events-auto absolute -right-7 -bottom-7 size-14 cursor-nwse-resize rounded-pill bg-link shadow-handle',
      'hover:scale-125 hover:outline-none focus-visible:scale-125 focus-visible:shadow-handled focus-visible:outline-none',
      'motion-safe:transition-transform motion-safe:duration-hover'
    ],

    mark: 'block max-w-full flex-none cursor-pointer outline-2 outline-offset-3 data-held:outline-link motion-safe:duration-move',

    name: [
      'cursor-pointer rounded-pill border border-rule px-11 py-5 font-numerals text-11.84/1.2 text-ink',
      'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-link',
      'motion-safe:transition motion-safe:duration-hover'
    ],

    spot: 'pointer-events-none absolute rounded-6 opacity-0 shadow-spotlight data-placed:opacity-100 motion-safe:duration-settle'
  },

  variants: {
    dragging : { false: { mark: 'motion-safe:transition-all' }, true: { mark: 'motion-safe:transition' } },
    held     : { false: { mark: 'opacity-28' }, true: {} },
    peeked   : { false: {}, true: {} },
    touch    : { false: { mark: 'rounded-2' }, true: { mark: 'rounded-icon' } },
    tracking : { false: { spot: 'motion-safe:transition-all' }, true: { spot: 'motion-safe:transition-opacity' } },

    named: {
      checked : { name: 'bg-elevated ring-2 ring-link' },
      peeked  : { name: 'bg-elevated ring-1 ring-link' },
      resting : { name: 'bg-raised hover:bg-elevated hover:ring-1 hover:ring-link' }
    }
  },

  compoundVariants: [
    { class: { mark: 'outline-transparent' }, held: false, peeked: false },
    { class: { mark: 'outlined-link/55' }, held: false, peeked: true }
  ]
})

/**
 * The spotlight's handle, the held mark's grip, which a reader drags from its
 * corner or steps with the arrow keys, with the mark's size standing beside it.
 */
function handle({ grips, held, sizes }: Holding): VNode[] {
  const grip = grips[held.value]
  return [
    <span {...mergeProps(grip.slider, grip.track, { class: PARTS().handle() })} />,
    <span aria-hidden='true' class={PARTS().readout()}>{`${Math.round(sizes[held.value])} px`}</span>
  ]
}

/**
 * One mark set in the scene at its size as its file draws it, which a reader
 * picks by clicking it and marks by pointing at it.
 */
function mark(path: Path, { drawn, grips, held, peeked, sizes }: Holding): VNode[] {
  const kept = path === held.value
  return [
    <img
      alt=''
      aria-hidden='true'
      class={PARTS({
        dragging : grips[held.value].dragging.value,
        held     : kept,
        peeked   : path === peeked.value,
        touch    : path === 'docs/assets/touch.svg'
      }).mark()}
      data-held={kept ? '' : undefined}
      data-peeked={path === peeked.value ? '' : undefined}
      onClick={() => { held.value = path }}
      onPointerenter={() => { peeked.value = path }}
      onPointerleave={() => { peeked.value = undefined }}
      ref={drawn[path]}
      src={emblems.SOURCES[path]}
      style={{ [emblems.SIZES[path].side]: `${sizes[path]}px` }}
    />
  ]
}

/**
 * The names of the marks as one radio group, each one a reader points at to
 * mark it in the scene or picks to hold the spotlight on it.
 */
function names({ held, peeked }: Holding, picking: Choice<Path>): VNode {
  return (
    <div {...mergeProps(picking.group, { 'aria-label': 'Marks', 'class': PARTS().names() })}>
      {emblems.PATHS.map(path => {
        const looked = path === peeked.value && path !== held.value
        return (
          <label
            {...mergeProps(picking.option(path), {
              'class'          : PARTS({ named: path === held.value ? 'checked' : looked ? 'peeked' : 'resting' }).name(),
              'data-peeked'    : looked ? '' : undefined,
              'onFocusin'      : () => { peeked.value = path },
              'onFocusout'     : () => { peeked.value = undefined },
              'onPointerenter' : () => { peeked.value = path },
              'onPointerleave' : () => { peeked.value = undefined }
            })}
          >
            {picking.radio(path)}
            {emblems.named(path)}
          </label>
        )
      })}
    </div>
  )
}

/**
 * A button taking each mark back to the size it rests at, the one for the held
 * mark shown and the rest held in one stack beside it.
 */
function resets({ held, sizes }: Holding): VNode {
  return (
    <Stack class={PARTS().resets()} shown={held.value}>
      {{
        default: () => emblems.PATHS.map(path => (
          <button class='tm-button tm-button-compact' key={path} onClick={() => { sizes[path] = emblems.SIZES[path].shown }} type='button'>
            {`Reset ${emblems.named(path)}`}
          </button>
        ))
      }}
    </Stack>
  )
}

/**
 * A browser window drawn as a scene, with the favicon on its tab, the touch
 * icon among its favorites, the logo in its navigation bar, and the title on
 * its page, the window reading as one picture.
 */
const scene = (holding: Holding): VNode => (
  <BrowserWindow label='A browser window showing each mark where the site sets it'>
    {{
      icon  : () => mark('docs/public/favicon.svg', holding),
      logo  : () => mark('docs/assets/logo.svg', holding),
      title : () => mark('docs/assets/title.svg', holding),
      touch : () => mark('docs/assets/touch.svg', holding)
    }}
  </BrowserWindow>
)

/**
 * The spotlight over the held mark, measured against the stage and standing a
 * step out from the mark on every side, which follows the mark directly while
 * it grows or shrinks and for a beat after, so the spotlight never lags the
 * mark it holds, and glides whenever another mark is picked.
 */
function useSpot({ drawn, held, sizes }: Holding, stage: Ref<HTMLElement | undefined>): Spot {
  const framed   = reactive(useElementBounding(stage))
  const marked   = reactive(useElementBounding(() => drawn[held.value].value))
  const tracking = ref(false)
  const settling = useTimeoutFn(() => { tracking.value = false }, DURATIONS.settle, { immediate: false })
  watch(sizes, () => {
    tracking.value = true
    settling.start()
  })
  watch(held, () => {
    settling.stop()
    tracking.value = false
  })
  const placed = computed(() => marked.width > 0
    ? {
        height : `calc(${marked.height}px + var(--tm-space-12))`,
        left   : `calc(${marked.left - framed.left}px - var(--tm-space-6))`,
        top    : `calc(${marked.top - framed.top}px - var(--tm-space-6))`,
        width  : `calc(${marked.width}px + var(--tm-space-12))`
      }
    : undefined)
  return { placed, tracking }
}

/**
 * The marks' widget, a browser window drawn as a scene with each mark where the
 * site sets it, a spotlight holding the picked mark with the rest of the window
 * dimmed around it, and a handle on the spotlight's corner that resizes the
 * mark by dragging or by the arrow keys. Beneath it, the marks' names are one
 * radio group a reader points at or picks, beside a button taking the held mark
 * back to the size it rests at.
 */
export const Emblems = defineComponent({
  name: 'Emblems',

  setup(_, { slots }) {
    const kept                 = atRest()
    const picking              = new Choice(kept.held, emblems.PATHS)
    const stage                = shallowRef<HTMLElement>()
    const { placed, tracking } = useSpot(kept, stage)
    return () => (
      <div class={PARTS().base()} data-dragging={kept.grips[kept.held.value].dragging.value ? '' : undefined}>
        <div class={PARTS().stage()} ref={stage}>
          {scene(kept)}
          <div
            class={PARTS({ tracking: tracking.value }).spot()}
            data-placed={placed.value ? '' : undefined}
            data-tracking={tracking.value ? '' : undefined}
            style={placed.value}
          >
            {handle(kept)}
          </div>
        </div>
        <div class={PARTS().foot()}>
          {names(kept, picking)}
          {resets(kept)}
        </div>
        {everyValue(slots.default)}
      </div>
    )
  }
})
