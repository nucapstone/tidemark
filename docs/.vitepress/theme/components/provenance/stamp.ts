import { Intent, STAMPED, WORDS } from '@tidemark/kit/chrome'
import { useResizeObserver }      from '@vueuse/core'
import { useData }                from 'vitepress'
import {
  type VNode, cloneVNode, defineComponent, h, provide, shallowRef, useTemplateRef
} from 'vue'

import { type Field, fieldsOf }    from '../../../lib/shared/sandbox/fields.ts'
import type { Provenance, Visual } from '../../../lib/shared/sandbox/schemas.ts'
import { opening }                 from '../openings/openings.ts'

/**
 * How far from the words of the line a table folds shut on an open stamp's
 * fields must stand, in pixels.
 */
const CLEAR = 12

/**
 * The benchmark disk struck in the team's disk colors, a rim, a face ringed
 * inside it, and the surveyor's cross over a center dot.
 */
const disk = (side: string): VNode => h('svg', { 'aria-hidden': 'true', 'class': `tm-provenance-disk ${side}`, 'viewBox': '0 0 32 32' }, [
  h('circle', { class: 'tm-provenance-rim', cx: 16, cy: 16, r: 14.6 }),
  h('circle', { class: 'tm-provenance-face', cx: 16, cy: 16, r: 9.2 }),
  h('path', { class: 'tm-provenance-cross', d: 'M16 3.4v6M16 22.6v6M3.4 16h6M22.6 16h6' }),
  h('circle', { class: 'tm-provenance-dot', cx: 16, cy: 16, r: 1.9 })
])

/**
 * One field the stamp opens on, its word over its value, carrying its place in
 * the order the fields arrive in.
 */
const field = (each: Field, at: number): VNode => h('span', { class: 'tm-provenance-field', style: { '--tm-at': at } }, [
  h('span', { class: 'tm-caps tm-provenance-word' }, each.word),
  h('a', { class: 'tm-provenance-value', href: each.href, title: each.title }, each.label)
])

/**
 * The line a table folds shut on that the stamp `root` stands beside, or nothing
 * for a stamp on a line of its own.
 */
const lineOf = (root: HTMLElement | null): HTMLElement | null =>
  root?.parentElement?.querySelector('summary') ?? null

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
  props: { name: { required: true, type: String } },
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

    useResizeObserver(() => lineOf(root.value), measure)

    return () => h('span', {
      'class'      : ['tm-provenance', { 'tm-provenance-on': intent.on.value, 'tm-provenance-trades': trades.value }],
      'data-stamp' : props.name,
      'ref'        : 'root',
      ...intent.handlers
    }, [
      h('span', { 'aria-label': 'What this was built from', 'class': 'tm-provenance-row', 'ref': 'row', 'role': 'group',
        'style': { '--tm-count': fields.length } }, fields.map(field)),
      h('button', {
        'aria-expanded' : String(intent.on.value),
        'aria-label'    : `Built at commit ${short}, show what this was built from`,
        'class'         : 'tm-provenance-open',
        'type'          : 'button',
        'onClick'       : intent.press
      }, [
        h('span', { class: 'tm-caps tm-provenance-rest' }, short),
        h('span', { 'aria-hidden': 'true', 'class': 'tm-provenance-coin' }, [disk('tm-provenance-front'), disk('tm-provenance-back')])
      ])
    ])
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
    return () => recorded ? h('span', { class: 'tm-provenance-line' }, [h(Stamp, { name: props.name })]) : null
  }
})

/**
 * The stamp beneath a visual on a line of its own.
 *
 * Args:
 *   name: The visual's key.
 */
const stampLine = (name: string): VNode => h(StampLine, { name })

/**
 * A drawing the site places, marked with its key, beside its stamp, which
 * stands at the end of the values line the drawing sets, or on a line of its
 * own beneath it where it sets none. A section's drawing takes the section's
 * words in, and the drawing a page closes on takes the page it closes.
 */
export const Figure = defineComponent({
  props : {
    at   : { default: undefined, type: String },
    name : { required: true, type: String },
    of   : { default: undefined, type: String }
  },
  slots : WORDS,
  setup : (props, { slots }) => {
    const { theme } = useData<{ provenance: Provenance }>()
    const visual    = visualOf(theme.value.provenance, props.name)
    if (visual) provide(STAMPED, () => h(Stamp, { class: 'tm-caps', name: props.name }))
    return () => {
      const drawn = opening(props.name, { at: props.at, of: props.of, words: slots.default })
      return [drawn && cloneVNode(drawn, { 'data-visual': props.name }), visual?.valued ? null : stampLine(props.name)]
    }
  }
})
