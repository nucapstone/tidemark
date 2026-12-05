import { everyValue }                                 from '@tidemark/kit/chrome'
import { Choice }                                     from '@tidemark/kit/controls'
import { tv }                                         from 'tailwind-variants/lite'
import { withBase }                                   from 'vitepress'
import { type VNode, computed, defineComponent, ref } from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'
import { pageRoute }     from '../../../lib/shared/site/routes.ts'

/**
 * The widget's parts, the verdicts a reader picks among over each group of
 * corrections, each correction a fold opening on what it asked, what was tried,
 * why, what it found, and the figures and studies beside it.
 */
const PARTS = tv({
  slots: {
    base    : '@container grid gap-16',
    bar     : 'tm-card grid gap-10 px-16 py-12',
    body    : 'grid gap-8 border-t border-t-rule px-12 py-10',
    group   : 'grid gap-8',
    head    : 'caps text-quiet',
    list    : 'grid gap-8',
    name    : 'flex-1 text-16/1.25 text-ink',
    one     : 'tm-card',
    studies : 'flex flex-wrap gap-x-10 gap-y-6',
    summary : 'flex cursor-pointer flex-wrap items-center justify-between gap-x-10 gap-y-6 px-12 py-8',
    verdict : 'caps text-quiet'
  }
})()

/**
 * The questions a fold answers, each beside the field of the correction that
 * answers it.
 */
const ASKED = [
  ['Asked', 'question'],
  ['Tried', 'tried'],
  ['Why', 'why'],
  ['Found', 'found']
] as const

/**
 * The page listing each study as a note, which a widget drawn on another page,
 * as the Sandbox draws it, links across to.
 */
const PAGE = pageRoute('findings', 'corrections')

/**
 * The studies a correction rests on, each linking the note the page lists it
 * under.
 */
const studies = (each: corrections.Correction): VNode | null => each.studies.length === 0
  ? null
  : (
    <p class={PARTS.studies()}>
      {each.studies.map(key => <a href={`${withBase(PAGE)}#footnote-${key}`} key={key}>{corrections.citation(key)}</a>)}
    </p>
  )

/**
 * One correction as a fold, shut on its name and its verdict.
 */
const fold = (each: corrections.Correction): VNode => (
  <details class={PARTS.one()} data-verdict={each.verdict} key={each.key}>
    <summary class={PARTS.summary()}>
      <span class={PARTS.name()}>{each.name}</span>
      <span class={PARTS.verdict()}>{corrections.WORDS[each.verdict]}</span>
    </summary>
    <div class={PARTS.body()}>
      {each.verdict !== 'held' && ASKED.map(([label, field]) => <p key={field}><strong>{label}.</strong> {each[field]}</p>)}
      {each.figures.map(figure => <p key={figure}><strong>Shipped.</strong> {figure}.</p>)}
      {each.link && <p><a href={each.link} rel='noreferrer' target='_blank'>The issue carrying it</a></p>}
      {studies(each)}
    </div>
  </details>
)

/**
 * One group of corrections under the words that name it.
 */
const section = (group: corrections.Group): VNode => (
  <section class={PARTS.group()} data-group={group.key} key={group.key}>
    <h3 class={PARTS.head()}>{group.name}</h3>
    <div class={PARTS.list()}>{group.corrections.map(fold)}</div>
  </section>
)

/**
 * The corrections widget, which sets a picker of the verdicts to show, every
 * one or one alone, reachable by the arrow keys, over each group of corrections
 * as folds a reader opens, with the page's table folded shut beneath.
 */
export const Corrections = defineComponent({
  name: 'Corrections',

  setup(_, { slots }) {
    const shown    = ref<corrections.Shown>('all')
    const picking  = new Choice(shown, corrections.SHOWN)
    const counted  = corrections.counts()
    const groups   = computed(() => corrections.shownIn(shown.value))
    return () => (
      <div class={PARTS.base()}>
        <div class={PARTS.bar()}>
          {picking.pills('Verdicts', value => `${value === 'all' ? 'All' : corrections.WORDS[value]} ${counted[value]}`)}
        </div>
        {groups.value.map(section)}
        {everyValue(slots.default)}
      </div>
    )
  }
})
