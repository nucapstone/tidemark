import { Reach }                                from '@tidemark/kit/chrome'
import { Stack, Tabs }                          from '@tidemark/kit/controls'
import { useBrowserLocation }                   from '@vueuse/core'
import { tv }                                   from 'tailwind-variants/lite'
import { type PropType, type VNode, computed, defineComponent, mergeProps, shallowRef, watch } from 'vue'

import * as seals                               from '../../../lib/shared/data/seal.ts'
import type { Sealed }                          from '../../../lib/shared/site/content-schemas.ts'

/**
 * What the lede over the strip says each seal opens.
 */
const LEDE = 'Each seal opens one source’s credit, its license, and what Tidemark changed in its data.'
/**
 * Each part of a seal as the strip paints it, in the lead accent on the page.
 * Reaching a seal tints its core and fills its hairline's ring, and pressing it
 * widens its edge and fills its core, turning its drawing to the page's color.
 */
const PAINT: seals.Paint = {
  core    : { class: 'stroke-deep veil-deep/7 group-hover/seal:fill-tint group-aria-selected/seal:fill-deep' },
  edge    : { class: 'pen-deep group-aria-selected/seal:stroke-2.6' },
  hair    : { class: 'pen-quiet group-hover/seal:stroke-deep group-hover/seal:veil-deep/14' },
  land    : { class: 'veil-deep/22 stroke-none group-aria-selected/seal:veil-page/30' },
  line    : { class: 'pen-deep group-aria-selected/seal:stroke-page' },
  rim     : { class: 'fill-ink font-numerals font-500 tabular-nums whitespace-pre' },
  solid   : { class: 'solid-deep group-aria-selected/seal:fill-page' },
  surface : { class: 'pen-deep group-aria-selected/seal:stroke-page' }
}
/**
 * The parts of the seals: the lede, the strip of seals over their short names,
 * four abreast or two where the strip runs narrow, and beneath it the record
 * of the seal shown, its short name over its labeled lines, the label beside
 * each line or over it where the strip runs narrow.
 */
const PARTS = tv({
  slots: {
    base   : '@container mb-24',
    key    : 'caps text-quiet',
    label  : 'caps text-quiet @max-520:mt-12 @max-520:first:mt-0',
    lede   : 'mt-4 mb-18 font-text text-16/1.5 text-quiet italic',
    line   : 'm-0 min-w-0 font-text text-15/1.55 wrap-anywhere text-ink',
    link   : 'border-b border-deep text-ink no-underline hover:border-link hover:text-link',
    lines  : 'm-0 grid grid-cols-mark items-baseline gap-x-20 gap-y-10 @max-520:grid-cols-1 @max-520:gap-0',
    record : 'pt-22',
    seal   : 'block size-112 overflow-visible @max-520:size-132',
    short  : 'm-0 mb-14 font-title text-20/1.25 font-400 text-ink',
    url    : 'mt-2 block text-14 text-quiet',

    chip: [
      'mx-1 inline-flex rounded-pill bg-sunken px-6 font-numerals text-11.52/1.3 font-500 text-ink uppercase',
      'tabular-nums inset-ring-1 tinged-deep/55'
    ],

    doi: [
      'mt-4 flex flex-wrap items-baseline gap-x-8 font-numerals text-11.52/1.6 text-ink uppercase',
      'slashed-zero tabular-nums'
    ],

    name: [
      'border-b-2 border-transparent pb-4 text-center caps text-balance',
      'group-aria-selected/seal:border-deep'
    ],

    pick: [
      'group/seal grid min-w-0 cursor-pointer content-start justify-items-center gap-10 rounded-10 border-0',
      'bg-transparent px-4 pt-8 pb-6 text-quiet hover:text-ink focus-visible:focus-ring',
      'aria-selected:text-ink @max-520:px-0'
    ],

    strip: [
      'grid grid-cols-4 items-start gap-8 border-b border-rule pb-12 @max-520:grid-cols-2',
      '@max-520:gap-y-12'
    ]
  }
})

/**
 * An address without its scheme, each slash followed by a place a line may
 * break.
 */
const broken = (address: string): (string | VNode)[] =>
  address.replace(/^https:\/\//u, '').split('/').flatMap((part, at) => at ? ['/', <wbr />, part] : [part])

/**
 * A chip setting out `value` in the mono face, such as a year or a version.
 */
const chip = (value: string): VNode => <span class={PARTS().chip()}>{value}</span>

/**
 * The dataset's title linked to its DOI with the DOI beneath, or to its
 * address with the address beneath, broken after each slash.
 */
const data = (source: Sealed): VNode[] => [
  <a class={PARTS().link()} href={source.link}>{source.title}</a>,
  source.doi
    ? <span class={PARTS().doi()}><span class={PARTS().key()}>doi</span><span>{source.doi}</span></span>
    : <span class={PARTS().url()}>{broken(source.link)}</span>
]

/**
 * One seal's record: its short name over the lines its license sets out, the
 * data, the creators, the publisher and year, the license with its version and
 * the term requiring the credit, and what Tidemark changed.
 */
const record = (source: Sealed): VNode => {
  const parts = PARTS()
  const lines = {
    Data      : data(source),
    Creators  : [source.creators],
    Published : [`${source.publisher}, `, chip(source.year)],
    License   : [
      <a class={parts.link()} href={source.terms}>
        {source.license}{source.version ? [' ', chip(source.version)] : []}
      </a>,
      `, ${source.term}`
    ]
  }
  return (
    <div class={parts.record()} key={source.key}>
      <p class={parts.short()}>{source.short}</p>
      <dl class={parts.lines()}>
        {Object.entries(lines).flatMap(([label, line]) => [
          <dt class={parts.label()}>{label}</dt>,
          <dd class={parts.line()}>{line}</dd>
        ])}
        <dt class={parts.label()}>Changed</dt>
        <dd class={parts.line()} innerHTML={source.changed} />
      </dl>
    </div>
  )
}

/**
 * One seal as the strip draws it, its rim set along paths in the mono face.
 */
const struck = (source: Sealed): string => seals.seal(source, `rim-${source.key}`, PAINT, seals.stamped)

const sealButton = (
  source : Sealed,
  drawn  : string,
  reach  : Reach<Sealed>,
  tabs   : Tabs,
  parts  : ReturnType<typeof PARTS>
): VNode => (
  <button
    {...mergeProps(tabs.trigger(source.key), {
      class          : parts.pick(),
      onBlur         : reach.release,
      onFocus        : () => { reach.hold(source) },
      onPointerenter : () => { reach.hold(source) },
      onPointerleave : reach.release
    })}
    key={source.key}
  >
    <svg
      aria-hidden='true'
      class={parts.seal()}
      innerHTML={drawn}
      viewBox={`0 0 ${seals.RIM.size} ${seals.RIM.size}`}
    />
    <span class={parts.name()}>{source.short}</span>
  </button>
)

/**
 * The seals crediting each source whose license requires its credit, in one
 * strip under a lede, each over its short name. Reaching or pressing a seal
 * sets out its record beneath the strip, every record standing in one cell so
 * the page below never moves. An address whose hash names a seal, as a
 * figure's caption links to it, opens that seal's record.
 */
export const Seals = defineComponent({
  name: 'Seals',

  props: {
    sealed: { required: true, type: Array as PropType<readonly Sealed[]> }
  },

  setup(props) {
    const reach    = new Reach(shallowRef(props.sealed[0]!))
    const location = useBrowserLocation()
    const drawn    = Object.fromEntries(props.sealed.map(source => [source.key, struck(source)]))
    const tabs     = new Tabs(computed({
      get : () => reach.picked.value.key,
      set : key => {
        const named = props.sealed.find(source => source.key === key)
        if (named) reach.picked.value = named
      }
    }), { ids: { trigger: value => value }, label: 'The sources credited' })
    watch(() => location.value.hash, hash => {
      const named = props.sealed.find(({ key }) => hash === `#${key}`)
      if (named) reach.picked.value = named
    }, { immediate: true })
    return () => {
      const parts = PARTS()
      return (
        <div {...tabs.root} class={parts.base()}>
          <p class={parts.lede()}>{LEDE}</p>
          <div {...tabs.list} class={parts.strip()}>
            {props.sealed.map(source => sealButton(source, drawn[source.key]!, reach, tabs, parts))}
          </div>
          <Stack aria-live='polite' shown={reach.shown.value.key}>
            {{ default: () => props.sealed.map(source => <div {...tabs.panel(source.key, true)} key={source.key}>{record(source)}</div>) }}
          </Stack>
        </div>
      )
    }
  }
})
