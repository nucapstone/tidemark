import { useElementSize } from '@vueuse/core'
import { tv } from 'tailwind-variants/lite'
import { type Component, type FunctionalComponent, type VNode, computed, defineComponent, ref } from 'vue'

/**
 * The section of the site a step links, and what its preview draws of it for
 * the release and the widgets `Shown` names.
 */
export interface Preview {
  body: (shown: Shown) => VNode
  href: string
  title: string
  titled: boolean
}

/**
 * The release a preview draws for, and the widgets it draws.
 */
export interface Shown {
  tag: string
  widgets: Widgets
}

/**
 * The names of the widgets a preview draws as a still, every one but the Data
 * overview's clone, which the replay's seed draws live.
 */
export type Stilled = Exclude<keyof Widgets, 'shelf'>
/**
 * The widgets the previews draw, each by the name a step gives it.
 */
export type Widgets = Readonly<Record<'heights' | 'residuals' | 'shelf', Component>>
/**
 * The classes of the arrow `Onward` draws, moving on a little as the link is
 * pointed at.
 */
const ONWARD =
  'size-16 flex-none fill-none stroke-current stroke-1.5 group-hover:translate-x-3 ' +
  'motion-safe:transition-transform motion-safe:duration-hover motion-safe:ease-glide'
/**
 * The pieces of a step's preview window: the card, its bar holding the dots,
 * the page's address, and the link stretched over the whole card, and the
 * body beneath the bar.
 */
const WINDOW = tv({
  slots: {
    address: 'min-w-0 flex-1 truncate font-numerals text-12 leading-1.5 text-quiet group-hover:text-ink',
    bar: 'flex min-w-0 items-center gap-10 border-b border-rule bg-elevated px-12 py-6',
    body:
      'grid min-w-0 gap-6 px-12 pt-10 pb-12 group-data-open:motion-safe:animate-preview-rises ' +
      'group-data-open:motion-safe:under-wave',
    card:
      'group relative grid overflow-hidden rounded-8 border border-rule bg-page text-ink ' +
      'shadow-miniature ' +
      'hover:border-link hover:shadow-lift data-keyed:focus-ring motion-safe:transition ' +
      'motion-safe:duration-hover motion-safe:ease-glide',
    dot: 'block size-8 rounded-pill bg-muted-shown',
    dots: 'inline-flex flex-none gap-4 @max-600:hidden',
    open:
      'inline-flex flex-none items-center gap-6 caps text-12 font-500 text-link no-underline ' +
      'outline-none ' +
      'after:absolute after:inset-0',
    title: 'font-title text-17/1.3 text-ink'
  }
})

/**
 * The arrow a link out to a page ends on, which moves on a little as the link
 * is pointed at.
 */
export const Onward: FunctionalComponent = () => (
  <svg aria-hidden='true' class={ONWARD} viewBox='0 0 16 16'>
    <path d='M3 8h10M9 4l4 4-4 4' />
  </svg>
)
/**
 * The widget its default slot holds, drawn at the width `laid`, 640 where not
 * given, and shrunk to the frame's width, shown whole to its foot, out of
 * reach of the pointer, the keyboard, and assistive technology, so the preview
 * is one picture inside the window linking to its page. The frame stands as
 * tall as the shrunk widget, and both follow each change in the frame's size
 * and the widget's size, whether the step holding them opens, the window
 * resizes, or the widget's own content grows as it fills.
 */
export const Shrunk = defineComponent({
  name: 'ReproduceShrunk',

  props: {
    laid: { default: 640, type: Number }
  },

  setup(props, { slots }) {
    const frame = ref<HTMLElement>()
    const widget = ref<HTMLElement>()
    const { width } = useElementSize(frame)
    const { height } = useElementSize(widget)
    const scale = computed(() => width.value / props.laid)
    return (): VNode => (
      <span
        aria-hidden='true'
        class='relative block overflow-hidden'
        ref={frame}
        style={{ height: `${height.value * scale.value}px` }}
      >
        <span
          class='vp-doc pointer-events-none absolute top-0 left-0 block origin-top-left'
          inert
          ref={widget}
          style={{ transform: `scale(${scale.value})`, width: `${props.laid}px` }}
        >
          {slots.default?.()}
        </span>
      </span>
    )
  }
})
/**
 * A step's preview in a window whose bar holds the page's address and the one
 * link to that page, stretched over the whole window.
 */
export const Window: FunctionalComponent<{ preview: Preview; shown: Shown }> = ({ preview, shown }) => {
  const parts = WINDOW()
  return (
    <div class={parts.card()}>
      <span class={parts.bar()}>
        <span aria-hidden='true' class={parts.dots()}>
          <i class={parts.dot()} />
          <i class={parts.dot()} />
          <i class={parts.dot()} />
        </span>
        <span class={parts.address()}>{`tidemark.fyi${preview.href}`}</span>
        <a aria-label={`Open ${preview.title}, the page this previews`} class={parts.open()} href={preview.href}>
          Open
          <Onward />
        </a>
      </span>
      <span class={parts.body()}>
        {preview.titled ? <span class={parts.title()}>{preview.title}</span> : null}
        {preview.body(shown)}
      </span>
    </div>
  )
}
