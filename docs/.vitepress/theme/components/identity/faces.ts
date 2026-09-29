import { type VNode, defineComponent, h, mergeProps, ref } from 'vue'

import * as faces     from '../../../lib/shared/identity/faces.ts'
import { Choice }     from '../../controls/choice.ts'
import { Stack }      from '../../controls/stack.ts'
import { everyValue } from '../../controls/values.ts'

/**
 * The words each face is set in on the card, which the card's sheet sizes to
 * stand on one line in every face.
 */
export const SAMPLE = 'SWOT against Maine’s tide gauges'

/**
 * What one face sets on the site and the package the site loads it from, the
 * package linked to the page Fontsource keeps for it.
 */
function facts(kind: faces.Kind): VNode {
  const face = faces.FACES[kind]
  return h('div', { class: 'tm-faces-said', key: kind }, [
    h('span', { class: 'tm-caps' }, face.sets),
    h('a', { href: face.listing, rel: 'noreferrer', target: '_blank' }, [h('code', {}, face.package)])
  ])
}

/**
 * The sample set in one face, as a reader would meet the face on a page.
 */
const sample = (kind: faces.Kind): VNode =>
  h('p', { class: 'tm-faces-sample', key: kind, style: { fontFamily: faces.familyOf(kind) } }, SAMPLE)

/**
 * One face a reader picks, as a tile naming the face in its own letters.
 */
const tile = (kind: faces.Kind, picking: Choice<faces.Kind>): VNode =>
  h('button', mergeProps(picking.option(kind), {
    class : 'tm-faces-tile',
    style : { fontFamily: faces.familyOf(kind) },
    type  : 'button'
  }), [
    h('span', { 'aria-hidden': 'true', class: 'tm-faces-letters' }, 'Aa'),
    h('span', { class: 'tm-faces-name' }, faces.FACES[kind].family)
  ])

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
    return () => h('div', { class: 'tm-faces' }, [
      h('div', { class: 'tm-card tm-faces-lead' }, [
        h(Stack, { shown: kind.value }, () => faces.ORDER.map(sample)),
        h(Stack, { class: 'tm-faces-facts', shown: kind.value }, () => faces.ORDER.map(facts))
      ]),
      h('div', mergeProps(picking.group, { 'aria-label': 'Typefaces', class: 'tm-faces-tiles' }),
        faces.ORDER.map(one => tile(one, picking))),
      everyValue(slots.default)
    ])
  }
})
