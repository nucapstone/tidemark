import { withBase }    from 'vitepress'
import type { VNode }  from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'
import { pageRoute }     from '../../../lib/shared/site/routes.ts'
import { PARTS, roved, words } from './corrections-parts.tsx'
import { type Held, toggled } from './corrections-state.ts'

/**
 * The page listing each study as a note, which a widget drawn on another page,
 * as the Sandbox draws it, links across to.
 */
const PAGE = pageRoute('findings', 'corrections')

/**
 * The studies a correction rests on, each linking the note the page lists it
 * under.
 */
const studies = (each: corrections.Correction): VNode => (
  <p class='m-0 flex flex-wrap gap-x-10 gap-y-6'>
    {each.studies.map(key => <a href={`${withBase(PAGE)}#footnote-${key}`} key={key}>{corrections.citation(key)}</a>)}
  </p>
)

/**
 * What a row shows in its heading: its name and verdict, and while shut its
 * question and answer, which the open card sets out instead. A correction
 * that held keeps its question, since its card shows only its issue.
 */
const headingOf = (each: corrections.Correction, open: boolean, held: Held): VNode => {
  const parts = PARTS({ open, verdict: each.verdict })
  return (
    <h4 class={parts.heading()}>
      <button
        aria-controls={`${each.key}-card`}
        aria-expanded={open}
        class={parts.summary()}
        data-heading=''
        id={`${each.key}-heading`}
        type='button'
        onClick={(event: MouseEvent) => { void held.open(each.key, event.currentTarget as HTMLElement) }}
        onKeydown={roved}
      >
        <span aria-hidden='true' class={parts.chev()} />
        <span class={parts.name()}>{each.name}</span>
        <span class={[parts.chip(), parts.verdict()]}>{corrections.WORDS[each.verdict]}</span>
        {(!open || each.verdict === 'held') && (
          <span class={parts.gist()}>
            <span class={parts.question()}>{words(each.question)}</span>
            {each.verdict !== 'held' && <span class='font-300'>{words(each.found)}</span>}
          </span>
        )}
      </button>
    </h4>
  )
}

/**
 * The page of an open card: the question, the answer large in the display
 * face, the shipped figures as a numbered list, the issue carrying the
 * correction, and the studies cited. A correction that held shows only the
 * issue and the studies.
 */
const pageOf = (each: corrections.Correction): VNode => {
  const parts = PARTS({ verdict: each.verdict })
  const told  = each.verdict !== 'held'
  return (
    <div class={parts.page()}>
      {told && <p class={parts.question()}>{words(each.question)}</p>}
      {told && <p class={parts.answer()}>{words(each.found)}</p>}
      {told && each.figures.length > 0 && (
        <div class='grid gap-4'>
          <span class={parts.label()}>Shipped</span>
          <ol class={parts.figures()}>{each.figures.map(figure => <li key={figure}>{words(`${figure}.`)}</li>)}</ol>
        </div>
      )}
      {each.link && <p class='m-0'><a href={each.link} rel='noreferrer' target='_blank'>The issue carrying it</a></p>}
      {each.studies.length > 0 && (
        <div class='grid gap-4'>
          <span class={parts.label()}>Studies</span>
          {studies(each)}
        </div>
      )}
    </div>
  )
}

/**
 * The margin of an open card: the verdict and what it means, then why, then
 * what was tried, each note ruled at its left in the verdict's hue. A
 * correction that held has none.
 */
const marginOf = (each: corrections.Correction): VNode | null => {
  if (each.verdict === 'held') return null
  const parts = PARTS({ verdict: each.verdict })
  const note  = (label: string, body: (VNode | string)[] | string, span = ''): VNode => (
    <div class={[parts.note(), span]}>
      <span class={parts.label()}>{label}</span>
      <p class={parts.verse()}>{body}</p>
    </div>
  )
  return (
    <div class={parts.margin()}>
      {note(corrections.WORDS[each.verdict], corrections.MEANINGS[each.verdict], '@min-660:col-span-2 @min-1000:col-span-1')}
      {note('Why', words(each.why))}
      {note('What we tried', words(each.tried))}
    </div>
  )
}

/**
 * One correction as a row, a heading pressed to open its card and fold the
 * card open before it, the card held out of the tab order while folded.
 */
const rowOf = (held: Held, each: corrections.Correction): VNode => {
  const open  = held.opened.value === each.key
  const parts = PARTS({ open, verdict: each.verdict })
  return (
    <article class={parts.row()} data-verdict={each.verdict} id={each.key} key={each.key}>
      <span class={parts.rail()} />
      {headingOf(each, open, held)}
      <div class={parts.panel()}>
        <div
          aria-labelledby={`${each.key}-heading`}
          class={parts.card()}
          id={`${each.key}-card`}
          inert={!open}
          role='region'
        >
          {pageOf(each)}
          {marginOf(each)}
        </div>
      </div>
    </article>
  )
}

/**
 * One group of corrections under the words that name it, a number, and a
 * count of those shown out of the group's whole beside a square for each,
 * faded where the verdict shown leaves it out, which folds shut on its name.
 */
export const section = (held: Held, group: corrections.Group): VNode => {
  const parts  = PARTS()
  const number = corrections.GROUPS.findIndex(each => each.key === group.key)
  const whole  = corrections.GROUPS[number]!.corrections
  const shown = new Set(group.corrections.map(each => each.key))
  return (
    <section class={parts.group()} data-group={group.key} key={group.key}>
      <div class={parts.head()}>
        <span class={parts.count()}>{String(number + 1).padStart(2, '0')}</span>
        <h3 class={[parts.heading(), 'flex-1']}>
          <button
            aria-expanded={!held.shut.value.has(group.key)}
            class={parts.toggle()}
            type='button'
            onClick={() => { held.shut.value = toggled(held.shut.value, group.key) }}
          >
            {group.name}<span aria-hidden='true' class={PARTS({ open: !held.shut.value.has(group.key) }).chev()} />
          </button>
        </h3>
        <span class={parts.squares()} aria-hidden='true'>
          {whole.map(each => <span class={PARTS({ faded: !shown.has(each.key), verdict: each.verdict }).square()} key={each.key} />)}
        </span>
        <span class={parts.count()}>{group.corrections.length} of {whole.length} corrections</span>
      </div>
      {!held.shut.value.has(group.key) && <div class={parts.list()}>{group.corrections.map(each => rowOf(held, each))}</div>}
    </section>
  )
}
