import { coded }       from '@tidemark/kit/chrome'
import { tv }          from 'tailwind-variants/lite'
import { withBase }    from 'vitepress'
import type { VNode }  from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'
import { pageRoute }     from '../../../lib/shared/site/routes.ts'
import { type Held, toggled } from './corrections-state.ts'

/**
 * The widget's parts: the pinned band of verdict bars over the groups, each
 * correction a row opening on its question and answer set as a ruled table.
 * The `verdict` variant gives each part its hue: a bar, the squares in it, a
 * row's rail, its tag, and the rule closing its answer.
 */
export const PARTS = tv({
  slots: {
    answer  : 'font-title text-24/1.35 text-ink motion-safe:transition-colors @min-660:text-27/1.3',
    bar     : 'relative flex min-w-max flex-col justify-center gap-4 rounded-9 px-10 py-8 ringed-ink/12',
    base    : '@container grid gap-16',
    band    : 'sticky z-5 grid gap-6 rounded-12 border border-rule bg-raised px-14 py-10 motion-safe:transition-shadow',
    body    : 'grid px-12 pt-4 pb-16 @min-660:pl-36',
    caption : 'm-0 min-h-20 text-14/1.4 text-quiet',
    cell    : 'group/cell relative z-1 flex h-24 min-w-3 flex-1 items-center focus-visible:focus-ring',
    chart   : 'flex flex-wrap gap-6',
    chev    : 'size-8 flex-none -rotate-45 border-r-1.5 border-b-1.5 border-quiet motion-safe:transition-transform '
            + 'group-open:rotate-45 motion-safe:duration-turn motion-safe:ease-glide',
    chip    : 'rounded-3 border px-6 py-2 caps text-ink',
    count   : 'caps text-quiet tabular-nums',
    fold    : 'tm-button tm-button-compact caps',
    folds   : 'flex items-center gap-6',
    gist    : 'm-0 grid basis-full gap-4 pl-20 text-16/1.45',
    group   : 'grid gap-4',
    head    : 'flex items-baseline gap-12 border-b border-rule pb-6',
    hint    : 'm-0 text-14/1.4 text-quiet',
    key     : 'absolute inset-0 cursor-pointer rounded-9 border-0 bg-transparent p-0 focus-visible:focus-ring',
    label   : 'caps text-quiet @min-660:w-132 @min-660:flex-none',
    list    : 'grid',
    name    : 'flex-1 basis-204 text-18/1.3 text-ink',
    part    : 'flex flex-col gap-4 border-t border-rule py-12 @min-660:flex-row @min-660:gap-24',
    pick    : 'pointer-events-none relative z-0 flex items-baseline justify-between gap-8 caps leading-1 text-ink',
    question: 'm-0 text-quiet italic',
    rail    : 'absolute inset-y-14 left-0 w-3 rounded-2',
    row     : 'group relative scroll-mt-104 border-b border-rule open:raised-ink/4',
    side    : 'flex items-center justify-between gap-12',
    rule    : 'border-t-2',
    summary : 'flex cursor-pointer flex-wrap items-baseline gap-x-12 gap-y-2 p-12 focus-visible:focus-ring '
            + 'marker:content-none',
    tick    : 'h-10 w-full rounded-2 motion-safe:transition-colors',
    toggle  : 'flex cursor-pointer items-baseline gap-10 border-0 bg-transparent p-0 text-start font-title '
            + 'text-24/1.2 text-ink hover:text-link focus-visible:focus-ring',
    verdict : 'flex-none',
    words   : 'm-0 min-w-0 flex-1 text-16/1.6 font-300 text-ink'
  },
  variants: {
    seen: {
      false : { cell: '' },
      true  : { cell: 'outline-2 outline-offset-1 outline-ink' }
    },
    shut: {
      false : { chev: 'rotate-45' },
      true  : { chev: '-rotate-45' }
    },
    stuck: {
      false : { band: 'rounded-12' },
      true  : { band: 'rounded-8 shadow-stuck', hint: 'hidden', caption: 'hidden' }
    },
    verdict: {
      failed : {
        bar   : 'raised-apricot-shown/10', chip: 'edge-apricot-shown/45 raised-apricot-shown/12',
        rail  : 'bg-apricot-shown', rule: 'border-apricot-shown', tick: 'bg-apricot-shown'
      },
      held: {
        bar   : 'raised-celadon-shown/10', chip: 'edge-celadon-shown/45 raised-celadon-shown/12',
        rail  : 'bg-celadon-shown', rule: 'border-celadon-shown', tick: 'bg-celadon-shown'
      },
      none: {
        bar   : 'raised-seacaller-shown/10', chip: 'edge-seacaller-shown/45 raised-seacaller-shown/12',
        rail  : 'bg-seacaller-shown', rule: 'border-seacaller-shown', tick: 'bg-seacaller-shown'
      },
      open: {
        bar   : 'raised-toronto-shown/10', chip: 'edge-toronto-shown/45 raised-toronto-shown/12',
        rail  : 'bg-toronto-shown', rule: 'border-toronto-shown', tick: 'bg-toronto-shown'
      }
    }
  }
})

/**
 * The page listing each study as a note, which a widget drawn on another page,
 * as the Sandbox draws it, links across to.
 */
const PAGE = pageRoute('findings', 'corrections')

/**
 * What a figure is, a number with the unit it counts in where it has one.
 */
const FIGURE = /(\d[\d,.]*(?:\s?(?:cm|km|m|%|min|minutes|passes|cycles|anchors|gauges))?)/u

/**
 * A line of a correction's words with each figure set in bold and each span
 * between backticks set as code.
 */
export const words = (line: string): (VNode | string)[] => coded(line).flatMap(piece => piece.code
  ? [<code>{piece.text}</code>]
  : piece.text.split(FIGURE).map((text, index) => index % 2 === 1 ? <strong class='font-700'>{text}</strong> : text))

/**
 * One verdict as a bar as wide as its share of the corrections, its name and
 * count inside it over a square for each correction, which links to the row,
 * fills while the row stands open, and rings while the row shows in the window.
 */
export const barOf = (held: Held, verdict: corrections.Verdict, counted: Readonly<Record<string, number>>): VNode => {
  const parts   = PARTS({ verdict })
  const pressed = held.picked.value.has(verdict)
  const dimmed  = held.picked.value.size > 0 && !pressed
  return (
    <div class={parts.bar()} key={verdict} style={{ flex: `${counted[verdict]} 1 0` }}>
      <button
        aria-label={`${corrections.WORDS[verdict]}, ${counted[verdict]} corrections`}
        aria-pressed={pressed}
        class={parts.key()}
        type='button'
        onClick={(event: MouseEvent) => { held.press(verdict, event.metaKey || event.ctrlKey) }}
        onKeyup={(event: KeyboardEvent) => { if (event.key === ' ') event.preventDefault() }}
        onKeydown={(event: KeyboardEvent) => {
          if (event.key !== ' ') return
          event.preventDefault()
          held.press(verdict, true)
        }}
      />
      <span class={[parts.pick(), dimmed ? 'text-quiet' : '']}>
        <span>{corrections.WORDS[verdict]}</span><b class='font-700'>{counted[verdict]}</b>
      </span>
      <span class={['flex gap-2', dimmed ? 'opacity-35' : '']} role='group'>
        {corrections.GROUPS.flatMap(group => group.corrections
          .filter(each => each.verdict === verdict)
          .map(each => (
            <a
              aria-label={each.name}
              class={PARTS({ seen: held.seen.value.has(each.key) }).cell()}
              href={`#${each.key}`}
              key={each.key}
              onBlur={() => { held.resting.value = null }}
              onClick={(event: MouseEvent) => { event.preventDefault(); void held.reach(each, group.key) }}
              onFocus={() => { held.resting.value = each }}
              onPointerenter={() => { held.resting.value = each }}
              onPointerleave={() => { held.resting.value = null }}
            >
              <span class={[parts.tick(), held.opened.value.has(each.key) ? '' : 'opacity-45']} />
            </a>
          )))}
      </span>
    </div>
  )
}

/**
 * The studies a correction rests on, each linking the note the page lists it
 * under.
 */
const studies = (each: corrections.Correction): VNode | null => each.studies.length === 0
  ? null
  : (
    <p class='m-0 flex flex-wrap gap-x-10 gap-y-6'>
      {each.studies.map(key => <a href={`${withBase(PAGE)}#footnote-${key}`} key={key}>{corrections.citation(key)}</a>)}
    </p>
  )

/**
 * One labeled line of a correction's table, its label hung at the left.
 */
const part = (label: string, body: VNode | (VNode | string)[]): VNode => (
  <div class={PARTS().part()} key={label}>
    <span class={PARTS().label()}>{label}</span>
    {Array.isArray(body) ? <p class={PARTS().words()}>{body}</p> : body}
  </div>
)

/**
 * What a row shows shut: its name, its verdict, its question, and its answer,
 * which leaves the heading once the row opens.
 */
const summaryOf = (each: corrections.Correction): VNode => {
  const parts = PARTS({ verdict: each.verdict })
  return (
    <summary class={parts.summary()}>
      <span aria-hidden='true' class={parts.chev()} />
      <span class={parts.name()}>{each.name}</span>
      <span class={[parts.chip(), parts.verdict()]}>{corrections.WORDS[each.verdict]}</span>
      <p class={parts.gist()}>
        <span class={parts.question()}>{words(each.question)}</span>
        {each.verdict !== 'held' && <span class='font-300 group-open:hidden'>{words(each.found)}</span>}
      </p>
    </summary>
  )
}

/**
 * What a row shows open: why, what was tried, and the figures shipped as a
 * ruled table, closed by the answer under a rule in the verdict's hue, then
 * the issue and the studies.
 */
const bodyOf = (each: corrections.Correction): VNode => {
  const parts = PARTS({ verdict: each.verdict })
  const told  = each.verdict !== 'held'
  return (
    <div class={parts.body()}>
      {told && part('Why', words(each.why))}
      {told && part('What we tried', words(each.tried))}
      {told && each.figures.map(figure => part('Shipped', words(`${figure}.`)))}
      {told && (
        <div class={[parts.part(), parts.rule()]} key='answer'>
          <span class={parts.label()}>Answer</span>
          <p class={parts.answer()}>{words(each.found)}</p>
        </div>
      )}
      {each.link && part('Carried by', <a href={each.link} rel='noreferrer' target='_blank'>The issue carrying it</a>)}
      {each.studies.length > 0 && part('Studies', studies(each)!)}
    </div>
  )
}

/**
 * One correction as a row, which opens and shuts with the widget's record of
 * the rows open.
 */
const rowOf = (held: Held, each: corrections.Correction): VNode => (
  <details
    class={PARTS({ verdict: each.verdict }).row()}
    data-verdict={each.verdict}
    id={each.key}
    key={each.key}
    open={held.opened.value.has(each.key)}
    onToggle={(event: Event) => {
      held.opened.value = toggled(held.opened.value, each.key, (event.target as HTMLDetailsElement).open)
    }}
  >
    <span class={PARTS({ verdict: each.verdict }).rail()} />
    {summaryOf(each)}
    {bodyOf(each)}
  </details>
)

/**
 * One group of corrections under the words that name it, a number, and a
 * count, which folds shut on its name.
 */
export const section = (held: Held, group: corrections.Group, index: number): VNode => {
  const parts = PARTS({ shut: held.shut.value.has(group.key) })
  return (
    <section class={parts.group()} data-group={group.key} key={group.key}>
      <div class={parts.head()}>
        <span class={parts.count()}>{String(index + 1).padStart(2, '0')}</span>
        <h3 class='m-0 flex-1 border-0 p-0'>
          <button
            aria-expanded={!held.shut.value.has(group.key)}
            class={parts.toggle()}
            type='button'
            onClick={() => { held.shut.value = toggled(held.shut.value, group.key) }}
          >
            {group.name}<span aria-hidden='true' class={parts.chev()} />
          </button>
        </h3>
        <span class={parts.count()}>{group.corrections.length} corrections</span>
      </div>
      {!held.shut.value.has(group.key) && <div class={parts.list()}>{group.corrections.map(each => rowOf(held, each))}</div>}
    </section>
  )
}

