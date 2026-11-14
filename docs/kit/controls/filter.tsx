import * as dialog from '@zag-js/dialog'
import { tv }      from 'tailwind-variants/lite'
import {
  type ExtractPropTypes, type PropType, type Slot, type VNode, Teleport, defineComponent, nextTick, onMounted, ref, watch
} from 'vue'

import { type Named, markKey } from '../chrome/key.tsx'
import { useConnected }        from './machine.ts'

/**
 * The filter's parts: the head the figure sets it in, or the key fixed at
 * the window's lower right corner that fades down out of the way while the
 * card stands open, its trigger naming what the figure shows beside the
 * filter's own word, the backdrop, and the card, under its title and close,
 * over its body and its foot. The card is a sheet across the window's foot
 * sliding up from below it where the window runs narrow, and a card at the
 * window's lower right corner grown from it as it fades in otherwise.
 */
const PARTS = tv({
  slots: {
    backdrop : 'fixed inset-0 duration-settle ease-glide motion-safe:transition-opacity',
    body     : 'min-h-0 flex-1 overflow-y-auto overscroll-contain',
    close    : 'tm-button tm-button-compact grid size-28 shrink-0 place-items-center p-0',
    foot     : 'flex items-center border-t border-rule',
    head     : 'flex min-w-0 items-center justify-between gap-12',
    named    : 'grid min-w-0 gap-2',
    over     : 'pointer-events-none absolute right-0 bottom-full mb-8',
    rows     : 'flex min-w-0 items-center gap-10 p-4 pr-8',
    title    : 'm-0 border-0 p-0 font-title text-21 leading-28 text-ink',
    top      : 'flex items-center justify-between gap-8 border-b border-rule',

    card: [
      'fixed flex flex-col overflow-hidden border-rule bg-raised shadow-lift outline-none',
      'duration-settle ease-glide motion-safe:transition'
    ],
    trigger: [
      'relative flex max-w-full min-w-0 cursor-pointer overflow-hidden rounded-16 border border-rule bg-raised',
      'text-left outline-none focus-visible:focus-ring',
      'duration-settle ease-glide active:translate-y-1 motion-safe:transition-transform'
    ],
    word: 'tm-button tm-button-compact ml-4 flex w-84 shrink-0 items-center justify-center gap-6 leading-16'
  },
  variants: {
    corner: {
      false : { head: 'relative' },
      true  : {
        head    : 'fixed right-16 bottom-16 duration-settle ease-glide motion-safe:transition',
        trigger : 'shadow-lift'
      }
    },
    narrow: {
      false : { card: 'right-16 bottom-16 origin-bottom-right rounded-16 border' },
      true  : { card: 'inset-x-0 bottom-0 rounded-t-16 border-t' }
    },
    open: {
      false : { backdrop: 'pointer-events-none opacity-0', card: 'pointer-events-none' },
      true  : { backdrop: 'opacity-100' }
    }
  }
})

/**
 * Draws the filter's sliders, two rules each with its knob.
 */
const sliders = (): VNode => (
  <svg aria-hidden='true' class='size-14 shrink-0' viewBox='0 0 16 16'>
    <path class='fill-none stroke-current stroke-1.5' d='M2,5 H14 M2,11 H14' />
    <circle class='fill-current' cx={10.5} cy={5} r={2.2} />
    <circle class='fill-current' cx={5.5} cy={11} r={2.2} />
  </svg>
)

/**
 * Draws the close's cross, 12 px square.
 */
const cross = (): VNode => (
  <svg aria-hidden='true' class='size-12' viewBox='0 0 12 12'>
    <path class='fill-none stroke-current stroke-1.5' d='M2,2 L10,10 M10,2 L2,10' />
  </svg>
)

/**
 * Draws the filter's own word, which fills with the link's water while `lit`,
 * after the link's pause where it `waits` on a pointer or the focus.
 */
const wordOf = (lit: boolean, waits: boolean): VNode => (
  <span
    aria-hidden='true'
    class={PARTS().word()}
    style={{
      '--tm-water'      : lit ? '1' : '0',
      'borderColor'     : lit ? 'var(--tm-link)' : 'transparent',
      'color'           : lit ? 'var(--tm-page)' : 'var(--tm-link)',
      'transitionDelay' : waits ? 'var(--tm-pause-link)' : '0ms'
    }}
  >
    {sliders()}Filter
  </span>
)

/**
 * Writes a padding of `sides` px from the declared spacing, in the order CSS
 * reads a padding's sides.
 */
const spaced = (...sides: number[]): string => sides.map(side => `var(--tm-space-${side})`).join(' ')

/**
 * Places a trigger fixed at the window's corner, above the page and inside
 * the window's width, fading down out of the way while the card is `open`.
 */
const cornered = (open: boolean): Record<string, string | number> => ({
  maxWidth  : 'calc(100vw - var(--tm-space-32))',
  opacity   : open ? 0 : 1,
  transform : open ? 'translateY(var(--tm-space-12))' : 'none',
  zIndex    : 'var(--vp-z-index-local-nav)'
})

/**
 * The filter's properties, each described where `Filter` names them.
 */
const PROPS = {
  corner : { default: false, type: Boolean },
  detail : { required: true, type: String },
  label  : { required: true, type: String },
  lit    : { default: false, type: Boolean },
  marks  : { default: () => [], type: Array as PropType<readonly Named[]> },
  narrow : { default: false, type: Boolean },
  pad    : { default: 16, type: Number },
  room   : { type: Number },
  title  : { required: true, type: String },
  width  : { required: true, type: Number }
} as const

type Props = ExtractPropTypes<typeof PROPS>

/**
 * Holds a filter's state on Zag.js's `dialog` machine: whether its card
 * stands open, whether it draws the card's body, which it keeps doing until
 * the card's motion ends or, where no motion runs, until it shuts, whether a
 * pointer or the focus rests on its trigger, and the card itself.
 */
function useHeld() {
  const [open, drawn, hot] = [ref(false), ref(false), ref(false)]
  const card               = ref<HTMLElement>()
  const api                = useConnected(dialog.machine, dialog.connect, () => ({
    'aria-label'   : 'Filters',
    'onOpenChange' : (details: dialog.OpenChangeDetails) => { open.value = details.open },
    'open'         : open.value
  }))
  watch(open, async opened => {
    if (opened) drawn.value = true
    else await nextTick(() => { if (card.value?.getAnimations().length === 0) drawn.value = false })
  })
  const ended = (event: TransitionEvent): void => {
    if (!open.value && event.target === event.currentTarget) drawn.value = false
  }
  return { api, card, drawn, ended, hot, open }
}

type Held = ReturnType<typeof useHeld>

/**
 * Draws the filter's trigger, its `glyph` beside its title over its detail
 * and its own word, lit while a pointer or the focus rests on it or while
 * the filter is `lit`.
 */
function triggerOf(props: Props, { api, hot }: Held, glyph?: Slot): VNode {
  const rest = (on: boolean) => (): void => { hot.value = on }
  return (
    <button
      {...api.value.getTriggerProps()}
      aria-label={`${props.title}, ${props.detail}, ${props.label}`}
      class={PARTS().trigger()}
      data-filter='key'
      onBlur={rest(false)}
      onFocus={rest(true)}
      onPointerenter={rest(true)}
      onPointerleave={rest(false)}
    >
      <span class={PARTS().rows()}>
        {glyph?.()}
        <span class={PARTS().named()} style={props.room ? { width: `${props.room}px` } : undefined}>
          <span class='truncate font-title text-16 leading-20 text-ink'>{props.title}</span>
          {' '}
          <span class='truncate caps leading-16 text-quiet tabular-nums'>{props.detail}</span>
        </span>
        {' '}
        {wordOf(hot.value || props.lit, hot.value)}
      </span>
    </button>
  )
}

/**
 * Draws the filter's backdrop and its card, the card's title and close over
 * the `body` and the `foot` it holds, as a sheet or a corner card.
 */
function cardOf(props: Props, { api, card, drawn, ended, open }: Held, body?: Slot, foot?: Slot): VNode[] {
  const parts                      = PARTS({ narrow: props.narrow, open: open.value })
  const { hidden: _, ...backdrop } = api.value.getBackdropProps()
  const { hidden: __, ...content } = api.value.getContentProps()
  const pad                        = props.pad
  return [
    <div {...backdrop} aria-hidden='true' class={parts.backdrop()} data-filter='backdrop'
      style={[backdrop.style, { background: 'var(--vp-backdrop-bg-color)', zIndex: 'var(--vp-z-index-backdrop)' }]}
      onClick={() => { api.value.setOpen(false) }} />,
    <div
      {...content}
      class={parts.card()}
      data-filter='card'
      inert={!open.value}
      ref={card}
      style={[content.style, {
        maxHeight  : 'calc(100dvh - var(--tm-space-64))',
        transform  : open.value ? 'none' : props.narrow ? 'translateY(105%)' : 'scale(0.12)',
        visibility : drawn.value ? 'visible' : 'hidden',
        zIndex     : 'calc(var(--vp-z-index-backdrop) + 1)',
        ...props.narrow ? {} : { opacity: open.value ? 1 : 0, width: `${props.width + 2 * pad + 2}px` }
      }]}
      onTransitionend={ended}
    >
      <div class={parts.top()} style={{ padding: spaced(pad, pad, 12) }}>
        <h2 {...api.value.getTitleProps()} class={parts.title()}>Filters</h2>
        <button {...api.value.getCloseTriggerProps()} aria-label='Close the filters' class={parts.close()}>
          {cross()}
        </button>
      </div>
      <div class={parts.body()} style={{ padding: spaced(12, pad, pad) }}>
        {drawn.value ? body?.() : null}
      </div>
      {foot ? <div class={parts.foot()} style={{ padding: spaced(pad - 8, pad, pad - 4) }}>{foot()}</div> : null}
    </div>
  ]
}

/**
 * A figure's filter, set in the figure's own head, or a page's, fixed at the
 * window's lower right corner where `corner` is set: a trigger naming what
 * the figure shows, its `title` over its `detail` beside the mark the `glyph`
 * slot draws and the filter's own word, which fills with the link's water
 * while a pointer or the focus rests on it, beside the figure's key, a
 * column of `marks` each holding its name back until a reader reaches for
 * it. The trigger opens a card on Zag.js's `dialog` machine, which keeps
 * the focus inside the card while it stands open, shuts it on Escape, on a
 * press outside it, or on its close, and hands the focus back to the
 * trigger. The card holds whatever the default slot lays out, which it
 * draws only while it stands open or moves, over the `foot` slot. The key
 * hangs from the head's end over the corner of the drawing beneath it. A
 * filter in the window's corner stands under whatever the `over` slot draws,
 * which takes no room and no press, and fades down out of the way with it
 * while its card stands open.
 *
 * Args:
 *   corner : Whether the trigger stands fixed at the window's corner.
 *   detail : The line under the title, in small capitals.
 *   label  : What the trigger is read out as after its title and detail.
 *   lit    : Whether the filter's own word fills as a pointer resting on it
 *     fills it, though at once, without the link's pause.
 *   marks  : Each mark the figure draws, in the order the key stacks them.
 *   narrow : Whether the card opens as a sheet across the window's foot.
 *   pad    : The card's padding, in pixels.
 *   room   : The width the title takes, in pixels, so the word beside it
 *     stands still as the title changes.
 *   title  : What the figure shows, in the display face.
 *   width  : The card's inner width, which the slots lay out across.
 */
export const Filter = defineComponent({
  name  : 'Filter',
  props : PROPS,

  setup(props, { slots }) {
    const held    = useHeld()
    const mounted = ref(false)
    onMounted(() => { mounted.value = true })
    return (): VNode => (
      <div class={PARTS({ corner: props.corner }).head()} data-filter='head' inert={props.corner && held.open.value}
        style={props.corner ? cornered(held.open.value) : undefined}>
        {props.corner && slots.over ? <div class={PARTS().over()}>{slots.over()}</div> : null}
        {triggerOf(props, held, slots.glyph)}
        {props.marks.length > 0 ? markKey('top-full right-6 mt-8', props.marks) : null}
        {mounted.value ? <Teleport to='body'>{cardOf(props, held, slots.default, slots.foot)}</Teleport> : null}
      </div>
    )
  }
})
