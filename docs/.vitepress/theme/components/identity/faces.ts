import { tv } from 'tailwind-variants/lite'
import { type VNode, defineComponent, h, mergeProps, ref } from 'vue'

import * as faces     from '../../../lib/shared/identity/faces.ts'
import { WIDGETS }    from '../../../lib/shared/identity/schemas.ts'
import { Choice }     from '../../controls/choice.ts'
import { Stack }      from '../../controls/stack.ts'
import { everyValue } from '../../controls/values.ts'

/**
 * The widget's parts, a card holding the sample over what the face sets and
 * its package, above a row of tiles, one per face, that falls into a column
 * where the widget runs narrow. A tile lifts under the pointer, and the picked
 * one takes the link's color along its top edge and a ring of the same color
 * around it.
 */
const PARTS = tv({
  slots: {
    base    : '@container grid gap-12',
    facts   : 'border-t border-t-rule pt-10',
    lead    : 'tm-card grid gap-10 px-16 pt-14 pb-12',
    letters : 'text-24 leading-1.05',
    name    : 'flex-1 truncate text-16 leading-1.25',
    said    : 'flex flex-wrap items-center justify-between gap-x-10 gap-y-6 text-quiet',
    sample  : 'text-ink',
    tiles   : 'grid auto-cols-fr grid-flow-col gap-8 @max-460:grid-flow-row',

    tile: [
      'flex cursor-pointer items-center gap-x-10 rounded-b-5 border border-t-2 border-rule px-10 py-8',
      'text-left text-ink hover:-translate-y-2 hover:bg-elevated hover:shadow-rise',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link',
      'motion-safe:transition motion-safe:duration-fade motion-safe:ease-glide'
    ]
  },

  variants: {
    picked: {
      false : { tile: 'bg-sunken' },
      true  : { tile: 'border-t-link bg-elevated shadow-rise ring-1 ring-link' }
    }
  }
})()
/**
 * The words each face is set in on the card, which the card sizes to stand on
 * one line in every face.
 */
export const SAMPLE = 'SWOT against Maine’s tide gauges'
/**
 * How large the sample stands, at the declared type size where the card
 * leaves it room and shrinking with the card below that.
 */
const SAMPLED = `min(var(--tm-text-${WIDGETS.faces.size}), ${WIDGETS.faces.fit}cqi)`

/**
 * What one face sets on the site and the package the site loads it from, the
 * package linked to the page Fontsource keeps for it.
 */
function facts(kind: faces.Kind): VNode {
  const face = faces.FACES[kind]
  return h('div', { class: PARTS.said(), key: kind }, [
    h('span', { class: 'tm-caps' }, face.sets),
    h('a', { href: face.listing, rel: 'noreferrer', target: '_blank' }, [h('code', {}, face.package)])
  ])
}

/**
 * The sample set in one face, as a reader would meet the face on a page.
 */
const sample = (kind: faces.Kind): VNode => h('p', {
  class : PARTS.sample(),
  key   : kind,
  style : { fontFamily: faces.familyOf(kind), fontSize: SAMPLED }
}, SAMPLE)

/**
 * One face a reader picks, as a tile naming the face in its own letters.
 */
function tile(kind: faces.Kind, picking: Choice<faces.Kind>): VNode {
  const option = picking.option(kind)
  return h('button', mergeProps(option, {
    class : PARTS.tile({ picked: option['aria-checked'] }),
    style : { fontFamily: faces.familyOf(kind) },
    type  : 'button'
  }), [
    h('span', { 'aria-hidden': 'true', class: PARTS.letters() }, 'Aa'),
    h('span', { class: PARTS.name() }, faces.FACES[kind].family)
  ])
}

/**
 * The faces' widget, which sets a short sample in the picked face on a
 * card, with what the face sets and the package the site loads it from beneath,
 * over a row of the faces a reader picks among, each naming itself in its own
 * letters. The card keeps one height whichever face is picked, and it opens on
 * the face of the words a reader is reading.
 */
export const Faces = defineComponent({
  name: 'Faces',

  setup(_, { slots }) {
    const kind    = ref<faces.Kind>('text')
    const picking = new Choice(kind, faces.ORDER)
    return () => h('div', { class: PARTS.base() }, [
      h('div', { class: PARTS.lead() }, [
        h(Stack, { shown: kind.value }, () => faces.ORDER.map(sample)),
        h(Stack, { class: PARTS.facts(), shown: kind.value }, () => faces.ORDER.map(facts))
      ]),
      h('div', mergeProps(picking.group, { 'aria-label': 'Typefaces', class: PARTS.tiles() }),
        faces.ORDER.map(one => tile(one, picking))),
      everyValue(slots.default)
    ])
  }
})
