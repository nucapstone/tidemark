import { everyValue }                       from '@tidemark/kit/chrome'
import { Choice, Stack }                    from '@tidemark/kit/controls'
import { tv }                               from 'tailwind-variants/lite'
import { type VNode, defineComponent, ref } from 'vue'

import * as faces from '../../../../lib/shared/identity/faces.ts'

/**
 * The widget's parts, a card holding the sample over what the face sets and
 * its package, above a row of tiles, one per face, that falls into a column
 * where the widget runs narrow. The sample stands at the type size the site
 * declares for it, which shrinks with the card where the card leaves it too
 * little room. A tile lifts under the pointer, and the picked one takes the
 * link's color along its top edge and a ring of the same color around it, as
 * the label Zag.js marks checked.
 */
const PARTS = tv({
  slots: {
    base    : '@container grid gap-12',
    facts   : 'border-t border-t-rule pt-10',
    lead    : 'tm-card grid gap-10 px-16 pt-14 pb-12',
    letters : 'text-24/1.05',
    name    : 'flex-1 truncate text-16 leading-1.25',
    said    : 'flex flex-wrap items-center justify-between gap-x-10 gap-y-6 text-quiet',
    sample  : 'text-fit-sample text-ink',
    tiles   : 'grid auto-cols-fr grid-flow-col gap-8 @max-460:grid-flow-row',

    tile: [
      'flex cursor-pointer items-center gap-x-10 rounded-b-5 border border-t-2 border-rule bg-sunken px-10 py-8',
      'text-left text-ink hover:-translate-y-2 hover:bg-elevated hover:shadow-rise',
      'data-focus-visible:focus-ring',
      'on:border-t-link on:bg-elevated on:shadow-rise on:ring-1 on:ring-link',
      'motion-safe:transition'
    ]
  }
})()
/**
 * The words each face is set in on the card, which the card sizes to stand on
 * one line in every face.
 */
export const SAMPLE = 'SWOT against Maine’s tide gauges'

/**
 * What one face sets on the site and the package the site loads it from, the
 * package linked to the page Fontsource keeps for it.
 */
function facts(kind: faces.Kind): VNode {
  const face = faces.FACES[kind]
  return (
    <div class={PARTS.said()} key={kind}>
      <span class='tm-caps'>{face.sets}</span>
      <a href={face.listing} rel='noreferrer' target='_blank'><code>{face.package}</code></a>
    </div>
  )
}

/**
 * The sample set in one face, as a reader would meet the face on a page.
 */
const sample = (kind: faces.Kind): VNode => (
  <p class={PARTS.sample()} key={kind} style={{ fontFamily: faces.familyOf(kind) }}>{SAMPLE}</p>
)

/**
 * One face a reader picks, as a tile naming the face in its own letters.
 */
const tile = (kind: faces.Kind, picking: Choice<faces.Kind>): VNode => (
  <label {...picking.option(kind)} class={PARTS.tile()} style={{ fontFamily: faces.familyOf(kind) }}>
    {picking.radio(kind)}
    <span aria-hidden='true' class={PARTS.letters()}>Aa</span>
    <span class={PARTS.name()}>{faces.FACES[kind].family}</span>
  </label>
)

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
    return () => (
      <div class={PARTS.base()}>
        <div class={PARTS.lead()}>
          <Stack shown={kind.value}>{{ default: () => faces.ORDER.map(sample) }}</Stack>
          <Stack class={PARTS.facts()} shown={kind.value}>{{ default: () => faces.ORDER.map(facts) }}</Stack>
        </div>
        <div {...picking.group} aria-label='Typefaces' class={PARTS.tiles()}>
          {faces.ORDER.map(one => tile(one, picking))}
        </div>
        {everyValue(slots.default)}
      </div>
    )
  }
})
