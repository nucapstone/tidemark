import { tv }                              from 'tailwind-variants/lite'
import type { FunctionalComponent, VNode } from 'vue'

import type { Fold }                                    from '../../../lib/shared/reproduce/fold.ts'
import { CHANGED, Chip, Costs, type Picked, Platforms } from './parts.tsx'
import { Onward, Window, type Widgets }                 from './previews.tsx'
import type { Leg }                                     from './steps.tsx'

/**
 * The pieces of an open step's command or sites: what to run them in, the
 * code block set large in the link's color, and each site's button in its
 * own color, ringed in it as it is pointed at.
 */
const ACT = tv({
  slots: {
    act   : 'grid min-w-0 gap-8',
    block : 'm-0 rounded-8 border-2 border-link shadow-lift',
    code  : 'pr-56 pl-20 text-14 font-500 whitespace-pre-wrap',
    go    : 'group inline-flex min-h-44 items-center gap-10 rounded-8 py-6 pr-16 pl-18 text-page '
          + 'no-underline shadow-lift '
          + 'focus-visible:focus-ring motion-safe:transition-shadow motion-safe:duration-hover '
          + 'motion-safe:ease-glide '
          + '@max-600:gap-x-8 @max-600:px-12',
    label : 'caps text-12 leading-1.5 font-500 text-link',
    note  : 'caps whitespace-nowrap text-page',
    port  : 'font-numerals text-15 font-500 text-page',
    sites : 'flex flex-wrap gap-10 @max-600:grid'
  },

  variants: {
    side: {
      rebuild: {
        go: 'bg-celadon-shown hover:ring-4 hover:ring-celadon-shown '
          + 'hover:ring-offset-2 hover:ring-offset-page'
      },

      release: {
        go: 'bg-toronto-shown hover:ring-4 hover:ring-toronto-shown '
          + 'hover:ring-offset-2 hover:ring-offset-page'
      }
    }
  }
})
/**
 * The pieces of a step's buoy: the ring that fills with water as the step
 * opens, the water rolling on and riding while it is open, and its number.
 */
const BUOY = tv({
  slots: {
    bob   : 'motion-safe:group-data-open:buoy-rides',
    buoy  : 'block size-40 overflow-visible group-data-open:size-48 @max-600:size-36 '
          + '@max-600:group-data-open:size-44',
    digit : 'fill-quiet font-title text-21 group-data-open:fill-ink group-data-open:stroke-page '
          + 'group-data-open:stroke-4 group-data-open:paint-stroke',
    level : 'translate-y-50 group-hover/n:translate-y-40 group-data-open:translate-y-20 '
          + 'motion-safe:transition-transform '
          + 'motion-safe:duration-travel motion-safe:ease-glide',
    n     : 'group/n z-1 grid w-48 cursor-pointer place-items-center self-center py-4 @min-600:w-52',
    ring  : 'fill-page stroke-toronto-shown stroke-1.5',
    water : 'veil-toronto-shown/38 motion-safe:group-data-open:buoy-rolls'
  }
})
/**
 * The pieces of a step: its row beside its buoy, its card, the header with
 * its title, its chip, its chevron, and the line it keeps while folded, and
 * the body it opens on, with the words, the preview, and the press opening
 * the next step on a row of its own at the body's foot, against its left
 * edge.
 */
const STEP = tv({
  slots: {
    card    : 'col-start-2 row-span-2 grid min-w-0 grid-rows-subgrid rounded-8 border border-rule '
            + 'group-data-open:edge-link/45 group-data-open:shadow-lift motion-safe:transition '
            + 'motion-safe:duration-hover motion-safe:ease-glide',
    chevron : 'grid size-28 flex-none place-items-center rounded-pill border-1.5 border-rule text-quiet '
            + 'group-hover/head:border-link group-hover/head:text-link group-data-open:rotate-180 '
            + 'group-data-open:border-toronto-shown group-data-open:text-deep motion-safe:transition '
            + 'motion-safe:duration-turn motion-safe:ease-glide',
    does    : 'm-0 grid list-none gap-4 border-t border-rule p-0 pt-12 text-14 text-quiet *:relative *:m-0 '
            + '*:pl-20 *:leading-1.5 *:before:absolute *:before:top-em-0.6 *:before:left-2 *:before:size-6 '
            + '*:before:rounded-pill *:before:border-1.5 *:before:border-quiet',
    extra   : 'block @min-600:col-span-full',
    figure  : 'm-0 grid min-w-0 content-start gap-10 @max-1000:w-full @max-1000:max-w-480 '
            + '@min-1000:col-2 @min-1000:row-span-2 @min-1000:row-start-1 @min-1000:self-start',
    head    : 'group/head flex w-full cursor-pointer flex-wrap items-center gap-x-16 gap-y-2 rounded-8 '
            + 'border-0 '
            + 'bg-transparent px-16 py-14 text-start text-ink focus-visible:focus-ring @max-600:p-12 '
            + '@min-1000:px-24 @min-1000:py-16',
    inner   : 'min-h-0 overflow-hidden',
    lede    : 'm-0 text-17/1.6 text-ink @min-600:col-span-2 @min-1000:col-span-full',
    next    : 'group col-span-full inline-flex min-h-32 cursor-pointer items-center gap-8 justify-self-start '
            + '@min-1000:col-span-1 @min-1000:col-start-1 @min-1000:self-start '
            + 'rounded-pill border '
            + 'border-transparent bg-transparent px-10 py-2 text-quiet hover:border-rule hover:text-link '
            + 'focus-visible:focus-ring motion-safe:transition-colors motion-safe:duration-hover',
    only    : '@max-600:order-1 @max-600:basis-full',
    panel   : 'grid grid-cols-1 gap-24 px-16 pt-4 pb-20 @max-600:gap-20 @max-600:px-12 @max-600:pb-16 '
            + '@min-1000:grid-cols-walked @min-1000:grid-rows-banded @min-1000:gap-x-32 @min-1000:px-24 @min-1000:pb-24 '
            + 'past-80:grid-cols-strode',
    prose   : 'grid min-w-0 grid-cols-1 content-start gap-18 '
            + 'group-data-open:motion-safe:animate-prose-surfaces '
            + '@min-600:grid-cols-compact @min-600:gap-x-28 @min-1000:grid-cols-1',
    step    : 'group grid grid-cols-mark grid-rows-banded',
    summary : 'order-2 basis-full text-14/1.45 text-quiet italic group-data-open:hidden',
    title   : 'min-w-0 flex-1 font-title text-21/1.3 text-ink group-hover/head:text-link '
            + 'group-data-open:text-30/1.15 @max-600:group-data-open:text-24 '
            + 'motion-safe:transition-colors motion-safe:duration-hover'
  }
})
/**
 * The wave a buoy's water draws, three wavelengths of 24 to either side, so
 * it rolls on without a seam.
 */
const WAVE = 'M-48 0q6-3.2 12 0t12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0V60H-48Z'

/**
 * The one thing step `leg` asks: its commands set large under what to run
 * them in, the release's tag flashing as a pick changes it, or its sites as
 * buttons in their colors.
 */
const Asked: FunctionalComponent<{ leg: Leg, tag: string }> = ({ leg: { act }, tag }) => {
  const slots = ACT()
  return (
    <div class={slots.act()}>
      <span class={slots.label()}>{act.label}</span>
      {act.kind === 'run'
        ? (
          <div class={[`language-${act.lang}`, 'vp-adaptive-theme', slots.block()]}>
            <button
              aria-label={`Copy ${act.lines.join(' then ')}`} class='copy' title='Copy Code' type='button'
            />
            <span class='lang hidden'>{act.lang}</span>
            <pre class='shiki vp-code'><code class={slots.code()}>
              {act.lines.map(line => <span class='line'>{marked(line, tag)}{'\n'}</span>)}
            </code></pre>
          </div>
        )
        : (
          <span class={slots.sites()}>
            {act.sites.map(site => {
              const side = ACT({ side: site.side })
              return (
                <a class={side.go()} href={site.href}>
                  <span class={side.port()}>{site.port}</span>
                  <span class={side.note()}>{site.note}</span>
                  <Onward />
                </a>
              )
            })}
          </span>
        )}
    </div>
  )
}
/**
 * A step's chevron, in a ring that turns over as the step opens.
 */
const Chevron: FunctionalComponent = () => (
  <span aria-hidden='true' class={STEP().chevron()}>
    <svg class='size-16 fill-none stroke-current stroke-1.75' viewBox='0 0 16 16'>
      <path d='M4.5 6.5 8 10l3.5-3.5' />
    </svg>
  </span>
)
/**
 * Step `leg`'s header: its title, the chip naming the one platform it runs
 * on, and its chevron, over the line it keeps while folded.
 */
const Head: FunctionalComponent<{ fold: Fold, id: string, leg: Leg }> = ({ fold, id, leg }) => {
  const slots = STEP()
  return (
    <button
      aria-controls={`${id}-panel-${leg.n}`}
      aria-expanded={fold.opens(leg.n)}
      class={slots.head()}
      id={`${id}-head-${leg.n}`}
      onClick={() => { fold.go(leg.n) }}
      onKeydown={(event: KeyboardEvent) => { fold.keyed(event, leg.n) }}
      ref={(element: unknown) => { if (element) fold.heads[leg.n] = element as HTMLElement }}
      type='button'
    >
      <span class={slots.title()}>{leg.title}</span>
      {leg.only
        ? <span class={slots.only()}><Chip glyph='disk' tone='warm'>{`${leg.only} only`}</Chip></span>
        : null}
      <Chevron />
      <span class={slots.summary()}>{leg.summary}</span>
    </button>
  )
}
/**
 * The quiet press at an open step's foot that opens the step after `at`, or
 * none after the last.
 */
const Next: FunctionalComponent<{ at: number, fold: Fold, legs: readonly Leg[] }> = ({ at, fold, legs }) => {
  const next = legs[at + 1]
  if (!next) return null
  return (
    <button class={STEP().next()} onClick={() => { fold.go(next.n, true) }} type='button'>
      <span class='caps'>Next</span>
      <span class='font-title text-15'>{next.title}</span>
      <Onward />
    </button>
  )
}
/**
 * Step `n`'s number in a buoy's ring that fills with water as the step opens.
 */
const Numeral: FunctionalComponent<{ id: string, n: number }> = ({ id, n }) => {
  const slots = BUOY()
  return (
    <svg aria-hidden='true' class={slots.buoy()} viewBox='0 0 48 48'>
      <defs><clipPath id={`${id}-ring-${n}`}><circle cx={24} cy={24} r={20.5} /></clipPath></defs>
      <circle class={slots.ring()} cx={24} cy={24} r={22.5} />
      <g clip-path={`url(#${id}-ring-${n})`}>
        <g class={slots.level()}><g class={slots.bob()}><path class={slots.water()} d={WAVE} /></g></g>
      </g>
      <text class={slots.digit()} dominant-baseline='central' text-anchor='middle' x={24} y={25}>{n}</text>
    </svg>
  )
}
/**
 * What an open step says: its lede, the one thing it asks beside the quieter
 * detail, and beneath both what that costs or where it runs the same.
 */
const Prose: FunctionalComponent<{ leg: Leg, picked: Picked }> = ({ leg, picked }) => {
  const slots = STEP()
  return (
    <div class={slots.prose()}>
      <p class={slots.lede()}>{leg.lede}</p>
      <Asked leg={leg} tag={picked.tag.value} />
      <ul class={slots.does()}>{leg.does.map(words => <li>{words}</li>)}</ul>
      {leg.extra
        ? (
          <span class={slots.extra()}>
            {leg.extra === 'costs' ? <Costs picked={picked} /> : <Platforms />}
          </span>
        )
        : null}
    </div>
  )
}
/**
 * The text `text` with a break allowed after each slash, so an address folds
 * at a path step.
 */
const broken = (text: string): (string | VNode)[] =>
  text.split(/(?<=\/)/u).flatMap((part, at) => at ? [<wbr />, part] : [part])

/**
 * The line `line` as spans, a break allowed after each slash so an address
 * folds at a path step, and the tag `tag` ending it keyed by its own text, so
 * a pick changing it draws it again and flashes it.
 */
function marked(line: string, tag: string): (string | VNode)[] {
  if (!line.endsWith(` ${tag}`)) return broken(line)
  return [...broken(line.slice(0, -tag.length)), <span class={CHANGED} key={tag}>{tag}</span>]
}
/**
 * Step `leg` beside its buoy: its header, and the body it folds open on, drawn
 * once the step is first opened and kept so it folds away in motion.
 */
export const Step: FunctionalComponent<{
  fold    : Fold
  id      : string
  leg     : Leg
  legs    : readonly Leg[]
  picked  : Picked
  widgets : Widgets
}> =
  ({ fold, id, leg, legs, picked, widgets }) => {
    const slots = STEP()
    const open  = fold.opens(leg.n) ? '' : undefined
    return (
      <li class={slots.step()} data-open={open}>
        <span class={BUOY().n()} onClick={() => { fold.go(leg.n) }}><Numeral id={id} n={leg.n} /></span>
        <div class={slots.card()}>
          <Head fold={fold} id={id} leg={leg} />
          <div class='fold-shell' data-open={open} inert={open === undefined}>
            <div
              aria-labelledby={`${id}-head-${leg.n}`} class={slots.inner()} id={`${id}-panel-${leg.n}`}
              role='region'
            >
              {fold.state.seen.has(leg.n)
                ? (
                  <div class={slots.panel()}>
                    <Prose leg={leg} picked={picked} />
                    <figure class={slots.figure()}>
                      <Window preview={leg.preview} shown={{ tag: picked.tag.value, widgets }} />
                    </figure>
                    <Next at={leg.n} fold={fold} legs={legs} />
                  </div>
                )
                : null}
            </div>
          </div>
        </div>
      </li>
    )
  }
