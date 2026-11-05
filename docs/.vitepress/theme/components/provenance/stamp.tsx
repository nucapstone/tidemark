import { Intent, STAMPED, WORDS } from '@tidemark/kit/chrome'
import { useResizeObserver }      from '@vueuse/core'
import { tv }                     from 'tailwind-variants/lite'
import { useData }                from 'vitepress'
import {
  type VNode, cloneVNode, defineComponent, provide, shallowRef, useTemplateRef
} from 'vue'

import { of }                      from '../../../lib/shared/drawing/paint.ts'
import { type Field, fieldsOf }    from '../../../lib/shared/sandbox/fields.ts'
import type { Provenance, Visual } from '../../../lib/shared/sandbox/schemas.ts'
import { opening }                 from '../openings/openings.tsx'

/**
 * How far from the words of the line a table folds shut on an open stamp's
 * fields must stand, in pixels.
 */
const CLEAR = 12

/**
 * The stamp's parts: the commit at rest in the small capitals, which gives way
 * at once to the fields and comes back once they have gone; the disk turning
 * over about its upright as the stamp opens, its face struck in the team's disk
 * and its back the same disk inked, as a stamp leaves the disk once it has been
 * pressed; and the fields in a row leftward of the disk, over the place the
 * commit rests in, each a word in small capitals over its value in the link's
 * ink, each arriving along the sine as it rises into place, a hairline between
 * each pair. It stands on a line of its own, or at the end of the line a widget
 * folds its table shut on, in that line's small capitals. A reader who prefers
 * reduced motion meets each change at once.
 */
const PARTS = tv({
  slots: {
    base : 'absolute right-0 flex items-center leading-1.25 whitespace-nowrap text-quiet',
    coin : [
      'relative block size-18 transform-3d',
      'motion-safe:transition-transform motion-safe:duration-turn motion-safe:ease-sine'
    ],
    cross : 'fill-none stroke-1.8',
    disk  : 'absolute inset-0 size-full overflow-visible backface-hidden',
    dot   : '',
    face  : 'stroke-disk-stamp stroke-1.1',
    field : [
      'grid gap-2 not-first:border-l not-first:border-rule not-first:pl-16 max-40:not-first:pl-10',
      'motion-safe:transition motion-safe:duration-arrive motion-safe:ease-sine'
    ],
    line : 'relative mt-12 mb-16 block h-28',
    open : 'flex h-full cursor-pointer items-center gap-10 perspective-coin focus-visible:rounded-2 focus-visible:focus-ring',
    rest : [
      'caps text-13 font-500 normal-case',
      'motion-safe:transition-opacity motion-safe:duration-arrive motion-safe:ease-sine'
    ],
    rim   : 'fill-disk-face stroke-disk-stamp stroke-1.4',
    row   : 'absolute top-1/2 right-28 flex -translate-y-1/2 gap-16 max-40:gap-10',
    value : [
      'font-numerals text-13 leading-1.25 font-500 text-link no-underline underline-offset-3 outline-none',
      'hover:underline focus-visible:underline max-40:text-12'
    ],
    word: 'caps leading-1.25 text-quiet'
  },

  variants: {
    back: {
      false : { cross: 'stroke-disk-stamp', dot: 'fill-disk-stamp', face: 'fill-disk-inner' },
      true  : { cross: 'stroke-disk-face', disk: 'rotate-y-180', dot: 'fill-disk-face', face: 'fill-disk-stamp' }
    },
    lined: {
      false : { base: 'top-0 h-18 caps' },
      true  : { base: 'top-1/2 -mt-18 h-36' }
    },
    on: {
      false: {
        coin  : 'motion-safe:delay-lead',
        field : 'pointer-events-none translate-y-3 opacity-0 motion-safe:delay-field-goes',
        rest  : 'motion-safe:delay-rest-returns'
      },
      true: {
        coin  : 'rotate-y-180',
        field : 'translate-y-0 opacity-100 motion-safe:delay-field-arrives',
        rest  : 'opacity-0'
      }
    }
  }
})

/**
 * The benchmark disk struck in the team's disk colors, which its mark's paint
 * sets, a rim, a face ringed inside it, and the surveyor's cross over a center
 * dot.
 */
function disk(back: boolean): VNode {
  const parts = PARTS({ back })
  return (
    <svg aria-hidden='true' class={[of('disk'), parts.disk()]} viewBox='0 0 32 32'>
      <circle class={parts.rim()} cx={16} cy={16} r={14.6} />
      <circle class={parts.face()} cx={16} cy={16} r={9.2} />
      <path class={parts.cross()} d='M16 3.4v6M16 22.6v6M3.4 16h6M22.6 16h6' stroke-linecap='round' />
      <circle class={parts.dot()} cx={16} cy={16} r={1.9} />
    </svg>
  )
}

/**
 * One field the stamp opens on, its word over its value, carrying its place in
 * the order the fields arrive in.
 */
const field = (on: boolean) => (each: Field, at: number): VNode => {
  const parts = PARTS({ on })
  return (
    <span class={parts.field()} style={{ '--tm-at': at }}>
      <span class={parts.word()}>{each.word}</span>
      <a class={parts.value()} href={each.href} title={each.title}>{each.label}</a>
    </span>
  )
}

/**
 * The line a table folds shut on that the stamp `root` stands beside, or nothing
 * for a stamp on a line of its own.
 */
const lineOf = (root: HTMLElement | null): HTMLElement | null =>
  root?.parentElement?.querySelector('summary') ?? null

/**
 * The elements whose size moves the fields of the stamp `root` against the
 * words of its line, meaning the line a table folds shut on, which a face
 * arriving late widens, and the holder of that line and the stamp, whose width
 * follows the window, or nothing for a stamp on a line of its own.
 */
function movedBy(root: HTMLElement | null): HTMLElement[] {
  const line = lineOf(root)
  return line ? [line, root!.parentElement!] : []
}

/**
 * Whether the fields `row` sets out, open, would reach the words of the line
 * a table folds shut on that the stamp `root` stands at the end of, which
 * then make way while it stands open.
 */
function reaches(root: HTMLElement | null, row: HTMLElement | null): boolean {
  const line = lineOf(root)
  if (!line || !row) return false
  const words = document.createRange()
  words.selectNodeContents(line)
  const right = Math.max(-Infinity, ...[...words.getClientRects()].map(box => box.right))
  return row.getBoundingClientRect().left < right + CLEAR
}

/**
 * The visual a stamp stands beneath, read from what the build records of every
 * visual the site places, or nothing for a drawing the build records as no
 * visual, which the sandbox's cabinet is.
 */
const visualOf = (built: Provenance, key: string): Visual | undefined =>
  built.visuals.find(each => each.key === key)

/**
 * The stamp beneath a visual: the commit the build read beside the benchmark
 * disk, at rest on the line beneath the visual, which turns over once a mouse
 * has rested on it for the pause `PAUSES.hold` names, or once it is pressed
 * or reached with the keyboard, as its fields write in along the line one after
 * another, the commit, the data file the visual reads, and the release whose
 * tars feed that file, each linking where it can be read. A pointer crossing it
 * on its way elsewhere opens nothing, and one leaving it closes it after the
 * pause `PAUSES.grace` names. On the line a widget's table folds shut on, where
 * its open fields would reach that line's own words, those words make way while
 * it stands open.
 */
const Stamp = defineComponent({
  props: {
    lined : { default: false, type: Boolean },
    name  : { required: true, type: String }
  },
  setup(props) {
    const { theme } = useData<{ provenance: Provenance }>()
    const built     = theme.value.provenance
    const fields    = fieldsOf(built, visualOf(built, props.name)!)
    const short     = built.commit.slice(0, 7)
    const root      = useTemplateRef<HTMLElement>('root')
    const row       = useTemplateRef<HTMLElement>('row')
    const intent    = new Intent(root)
    const trades    = shallowRef(false)
    const measure   = (): void => { trades.value = reaches(root.value, row.value) }

    useResizeObserver(() => movedBy(root.value), measure)

    return () => {
      const on    = intent.on.value
      const parts = PARTS({ lined: props.lined, on })
      return (
        <span
          class={parts.base()}
          data-on={on ? '' : undefined}
          data-stamp={props.name}
          data-trades={trades.value ? '' : undefined}
          ref='root'
          {...intent.handlers}
        >
          <span aria-label='What this was built from' class={parts.row()} ref='row' role='group' style={{ '--tm-count': fields.length }}>
            {fields.map(field(on))}
          </span>
          <button
            aria-expanded={on}
            aria-label={`Built at commit ${short}, show what this was built from`}
            class={parts.open()}
            onClick={intent.press}
            type='button'
          >
            <span class={parts.rest()}>{short}</span>
            <span aria-hidden='true' class={parts.coin()}>{disk(false)}{disk(true)}</span>
          </button>
        </span>
      )
    }
  }
})

/**
 * The stamp on a line of its own beneath a visual that sets no values line, or
 * nothing beneath a drawing the build records as no visual, under the name
 * `STAMP` registers, which the renderer sets after each drawing a page embeds.
 */
export const StampLine = defineComponent({
  props : { name: { required: true, type: String } },
  setup : props => {
    const { theme } = useData<{ provenance: Provenance }>()
    const recorded  = visualOf(theme.value.provenance, props.name) !== undefined
    return () => recorded ? <span class={PARTS().line()} data-stamp-line=''><Stamp lined name={props.name} /></span> : null
  }
})

/**
 * A drawing the site places, marked with its key, beside its stamp, which
 * stands at the end of the values line the drawing sets, or on a line of its
 * own beneath it where it sets none. A section's drawing takes the section's
 * words in, the drawing a page closes on takes the page it closes, and the
 * drawing itself takes whatever else is set on the figure.
 */
export const Figure = defineComponent({
  inheritAttrs : false,
  props        : {
    at   : { default: undefined, type: String },
    name : { required: true, type: String },
    of   : { default: undefined, type: String }
  },
  slots : WORDS,
  setup : (props, { attrs, slots }) => {
    const { theme } = useData<{ provenance: Provenance }>()
    const visual    = visualOf(theme.value.provenance, props.name)
    if (visual) provide(STAMPED, () => <Stamp name={props.name} />)
    return () => {
      const drawn = opening(props.name, { at: props.at, of: props.of, words: slots.default })
      return [drawn && cloneVNode(drawn, { ...attrs, 'data-visual': props.name }), visual?.valued ? null : <StampLine name={props.name} />]
    }
  }
})
