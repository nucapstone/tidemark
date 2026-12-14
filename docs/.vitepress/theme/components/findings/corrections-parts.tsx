import { coded }       from '@tidemark/kit/chrome'
import { tv }          from 'tailwind-variants/lite'
import type { VNode }  from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'
import type { Held }    from './corrections-state.ts'

/**
 * The widget's parts: the pinned band of verdict bars over the groups, each
 * correction a row whose open card sets its answer on a page beside a margin
 * of its verdict, why, and what was tried. The `verdict` variant gives each
 * part its hue: a bar, the squares in it, a row's rail, its tag, and the rule
 * at the left of each note in the margin.
 */
export const PARTS = tv({
  slots: {
    answer  : 'm-0 font-title text-24/1.35 text-ink @min-660:text-27/1.3',
    bar     : 'relative flex min-w-max flex-col justify-center gap-4 rounded-9 px-10 py-8 ringed-ink/12',
    base    : '@container grid gap-16',
    band    : 'sticky z-5 grid gap-6 rounded-12 border border-rule bg-raised px-14 py-10 motion-safe:transition-shadow',
    card    : 'grid min-h-0 gap-20 overflow-hidden px-12 @min-660:pl-36 @min-1000:grid-cols-compact @min-1000:gap-40',
    caption : 'm-0 min-h-20 text-14/1.4 text-quiet',
    cell    : 'group/cell relative z-1 flex h-24 min-w-3 flex-1 items-center focus-visible:focus-ring',
    chart   : 'flex flex-wrap gap-6',
    chev    : 'size-8 flex-none -rotate-45 border-r-1.5 border-b-1.5 border-quiet motion-safe:transition-transform '
            + 'motion-safe:duration-turn motion-safe:ease-glide',
    chip    : 'rounded-3 border px-6 py-2 caps text-ink',
    count   : 'caps text-quiet tabular-nums',
    figures : 'm-0 grid list-decimal gap-6 pl-20 text-16/1.5 font-300 text-ink',
    gist    : 'm-0 grid basis-full gap-4 pl-20 text-16/1.45',
    group   : 'grid gap-4',
    head    : 'flex flex-wrap items-baseline gap-x-12 gap-y-4 border-b border-rule pb-6',
    heading : 'm-0 border-0 p-0',
    hint    : 'm-0 text-14/1.4 text-quiet',
    key     : 'absolute inset-0 cursor-pointer rounded-9 border-0 bg-transparent p-0 focus-visible:focus-ring',
    label   : 'caps text-quiet',
    list    : 'grid',
    margin  : 'grid content-start gap-16 @min-660:grid-cols-2 @min-1000:grid-cols-1',
    name    : 'flex-1 basis-204 text-18/1.3 text-ink',
    note    : 'grid content-start gap-4 border-l-2 pl-12 text-16/1.5 font-300 text-ink',
    page    : 'grid max-w-688 content-start gap-16',
    panel   : 'grid motion-safe:duration-turn motion-safe:ease-glide',
    pick    : 'pointer-events-none relative z-0 flex items-baseline justify-between gap-8 caps leading-1 text-ink',
    question: 'm-0 text-quiet italic',
    rail    : 'absolute inset-y-14 left-0 w-3 rounded-2',
    row     : 'relative scroll-mt-104 border-b border-rule',
    squares : 'flex flex-wrap gap-3',
    square  : 'size-10 rounded-2 motion-safe:transition-opacity',
    summary : 'flex w-full cursor-pointer flex-wrap items-baseline gap-x-12 gap-y-2 border-0 bg-transparent p-12 '
            + 'text-start font-text text-inherit focus-visible:focus-ring',
    tick    : 'h-10 w-full rounded-2 motion-safe:transition-colors',
    toggle  : 'flex cursor-pointer items-baseline gap-10 border-0 bg-transparent p-0 text-start font-title '
            + 'text-24/1.2 text-ink hover:text-link focus-visible:focus-ring',
    verdict : 'flex-none',
    verse   : 'm-0 min-w-0'
  },
  variants: {
    faded: {
      false : {},
      true  : { square: 'opacity-25' }
    },
    open: {
      false : { chev: '-rotate-45', panel: 'grid-rows-shut' },
      true  : {
        card : 'pt-4 pb-16', chev: 'rotate-45', panel: 'grid-rows-struck motion-safe:transition-all', row: 'raised-ink/4'
      }
    },
    seen: {
      false : { cell: '' },
      true  : { cell: 'outline-2 outline-offset-1 outline-ink' }
    },
    stuck: {
      false : { band: 'rounded-12' },
      true  : { band: 'rounded-8 shadow-stuck', hint: 'hidden', caption: 'hidden' }
    },
    verdict: {
      failed : {
        bar   : 'raised-apricot-shown/10', chip: 'edge-apricot-shown/45 raised-apricot-shown/12',
        note  : 'border-apricot-shown', rail: 'bg-apricot-shown', square: 'bg-apricot-shown', tick: 'bg-apricot-shown'
      },
      held: {
        bar   : 'raised-celadon-shown/10', chip: 'edge-celadon-shown/45 raised-celadon-shown/12',
        note  : 'border-celadon-shown', rail: 'bg-celadon-shown', square: 'bg-celadon-shown', tick: 'bg-celadon-shown'
      },
      none: {
        bar   : 'raised-seacaller-shown/10', chip: 'edge-seacaller-shown/45 raised-seacaller-shown/12',
        note  : 'border-seacaller-shown', rail: 'bg-seacaller-shown', square: 'bg-seacaller-shown',
        tick  : 'bg-seacaller-shown'
      },
      open: {
        bar   : 'raised-toronto-shown/10', chip: 'edge-toronto-shown/45 raised-toronto-shown/12',
        note  : 'border-toronto-shown', rail: 'bg-toronto-shown', square: 'bg-toronto-shown', tick: 'bg-toronto-shown'
      }
    }
  }
})

/**
 * What a figure is, a number with the unit it counts in where it has one.
 */
const FIGURE = /(\d[\d,.]*(?:\s?(?:cm|km|m|%|min|minutes|passes|cycles|anchors|gauges))?)/u

/**
 * How far each key moves the focus among the row headings, the ends as far
 * as the first or last.
 */
const MOVES: Readonly<Partial<Record<string, number>>> = {
  ArrowDown : 1,
  ArrowUp   : -1,
  End       : Infinity,
  Home      : -Infinity
}

/**
 * A line of a correction's words with each figure set in bold and each span
 * between backticks set as code.
 */
export const words = (line: string): (VNode | string)[] => coded(line).flatMap(piece => piece.code
  ? [<code>{piece.text}</code>]
  : piece.text.split(FIGURE).map((text, index) => index % 2 === 1 ? <strong class='font-700'>{text}</strong> : text))

/**
 * Moves the focus along the row headings of the widget holding `event`'s
 * target on an arrow key, Home, or End.
 */
export const roved = (event: KeyboardEvent): void => {
  const move = MOVES[event.key]
  if (move === undefined) return
  event.preventDefault()
  const heading  = event.currentTarget as HTMLElement
  const headings = [...heading.closest('[data-corrections]')!.querySelectorAll<HTMLElement>('button[data-heading]')]
  headings[Math.max(0, Math.min(headings.length - 1, headings.indexOf(heading) + move))]?.focus()
}

/**
 * One verdict as a bar as wide as its share of the corrections, its name and
 * count inside it over a square for each correction, which links to the row,
 * fills while the row is open, and is outlined while the row is in the window.
 * The bar's own words name what its verdict means.
 */
export const barOf = (held: Held, verdict: corrections.Verdict, counted: ReturnType<typeof corrections.counts>): VNode => {
  const parts   = PARTS({ verdict })
  const pressed = held.picked.value === verdict
  const dimmed  = held.picked.value !== null && !pressed
  const meaning = `${corrections.WORDS[verdict]} means ${corrections.MEANINGS[verdict]}`
  return (
    <div class={parts.bar()} key={verdict} style={{ flex: `${counted[verdict]} 1 0` }}>
      <button
        aria-description={meaning}
        aria-label={`${corrections.WORDS[verdict]}, ${counted[verdict]} corrections`}
        aria-pressed={pressed}
        class={parts.key()}
        title={meaning}
        type='button'
        onClick={() => { held.press(verdict) }}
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
              <span class={[parts.tick(), held.opened.value === each.key ? '' : 'opacity-45']} />
            </a>
          )))}
      </span>
    </div>
  )
}
