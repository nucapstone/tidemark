import { Tabs }                            from '@tidemark/kit/controls'
import { flag }                            from '@tidemark/kit/drawing'
import { tv }                              from 'tailwind-variants/lite'
import { withBase }                        from 'vitepress'
import { type Ref, type VNode, computed }  from 'vue'

import { SOUNDINGS, type Sounded } from '../../../../lib/shared/front/plate/schemas.ts'
import type { Listed }             from '../../../../lib/shared/site/routes.ts'

/**
 * What the staff draws with, meaning the element its rungs and datum stand in,
 * the layer its water is drawn on, its ruling, and each section's graduation.
 */
export interface Staffed {
  graduations : readonly string[]
  ladder      : string
  staff       : Ref<HTMLElement | undefined>
  water       : Ref<SVGSVGElement | undefined>
}

/**
 * The parts of First Soundings' staff. A section's name and its number share one line a clearance below the
 * section's graduation, and the datum's label stands its own clearance below
 * the datum. Each number stands in the staff's gutter in the display face at
 * the questions' size, as a tide staff's figures are painted, and the lit one
 * takes the water's own color. Each graduation runs along its section's top
 * edge in the ladder's sand, and the lit one takes the waterline's color and
 * weight. The links step back to the quieter ink with the arrow keeping First
 * Soundings', and the lit row and the row under the pointer lift theirs, the
 * arrow stepping forward. A question breaks into lines of even length.
 */
const PARTS = tv({
  slots: {
    datum      : 'm-0 pt-10 pl-76 caps leading-19.6',
    graduation : 'pen-cashmere-shown stroke-1 data-on:stroke-toronto-shown data-on:stroke-1.5 motion-safe:transition-all',
    ladder     : 'pointer-events-none absolute top-0 left-0 size-full overflow-visible',
    row        : 'group/row relative m-0 pt-5 pr-12 pb-10 pl-76',
    rows       : 'm-0 flex list-none flex-col-reverse p-0',
    staff      : 'relative flex flex-col',
    water      : 'pointer-events-none absolute left-0 overflow-visible',

    asks: 'max-w-em-34 font-text text-15/1.45 font-400 text-balance italic',

    named: [
      'caps leading-19.6 text-quiet motion-safe:transition-colors',
      'group-hover/row:text-cashmere-text group-data-on/row:text-cashmere-text'
    ],

    number: [
      'absolute top-5 left-26 w-36 text-right font-title text-19 leading-19.6 font-400 text-quiet lining-nums',
      'tabular-nums group-data-on/row:text-deep motion-safe:transition-colors'
    ],

    opens: [
      'mt-3 text-14 font-500 text-quiet motion-safe:transition-colors',
      'group-hover/row:text-cashmere-text group-data-on/row:text-cashmere-text',
      'after:ml-em-0.3 after:inline-block after:text-cashmere-text after:content-opens',
      'group-hover/row:after:translate-x-3 motion-safe:after:transition-transform motion-safe:after:duration-hover',
      'group-focus-visible/rung:after:translate-x-3'
    ],

    rung: [
      'group/rung flex flex-col gap-1 font-400 text-ink no-underline',
      'focus-visible:rounded-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cashmere-text'
    ]
  }
})()
/**
 * The water's three strokes, its fill, the faint line under its surface, and
 * the surface itself, in the order the water is drawn, each beside its paint
 * and the surface's rounded joins.
 */
const POURED = [
  { class: 'veil-toronto-shown/10' },
  { class: 'pen-toronto-shown stroke-1 opacity-28' },
  { 'class': 'pen-toronto-shown stroke-2', 'stroke-linejoin': 'round' }
] as const

/**
 * A section's number as its rung prints it.
 */
const numbered = (index: number): string => String(index + 1).padStart(2, '0')

/**
 * One rung of the staff, a link that states its section's name, its question,
 * and the page it opens on, and raises the water as a reader reaches for it
 * through the handlers `reaching` gives it.
 */
export const rungOf = (section: Sounded, opener: Listed, reaching: Record<string, unknown>): VNode =>
  (
    <a {...reaching} class={PARTS.rung()} data-sounding='rung' href={withBase(opener.link)}>
      <span class={PARTS.named()}>{section.label}</span>
      <span class={PARTS.asks()} data-sounding='asks'>{section.asks}</span>
      <span class={PARTS.opens()}>{opener.title}</span>
    </a>
  )

/**
 * Builds the vertical reversed tablist backing the tide staff's rungs.
 */
export function useStaffTabs(at: Ref<number>, reach: (index: number) => void, panel?: string): Tabs {
  return new Tabs(computed({
    get : () => SOUNDINGS[at.value]!.slug,
    set : slug => {
      const index = SOUNDINGS.findIndex(one => one.slug === slug)
      if (index >= 0) reach(index)
    }
  }), {
    ids         : panel ? { content: () => panel } : undefined,
    label       : 'First soundings',
    loopFocus   : false,
    orientation : 'vertical',
    panels      : panel !== undefined,
    reversed    : true
  })
}

export type StaffTabs = Tabs

/**
 * The staff, read upward from its datum, meaning its water, its ruling with a
 * graduation along each section's top edge, and one row per section holding
 * the section's number beside its rung, where the section at `at` is lit.
 */
export function staffOf(
  { graduations, ladder, staff, water }: Staffed,
  at: number,
  rungs: readonly VNode[],
  list: Record<string, unknown> = {}
): VNode {
  return (
    <div class={PARTS.staff()} data-sounding='staff' ref={staff}>
      <svg aria-hidden='true' class={PARTS.water()} data-sounding='water' ref={water}>
        {POURED.map(paint => <path {...paint} />)}
      </svg>
      <svg aria-hidden='true' class={PARTS.ladder()} data-sounding='ladder'>
        <g innerHTML={ladder} />
        {...graduations.map((d, index) => <path class={PARTS.graduation()} d={d} data-on={flag(index === at)} />)}
      </svg>
      <ol {...list} class={PARTS.rows()}>
        {rungs.map((rung, index) =>
          (
            <li class={PARTS.row()} data-on={flag(index === at)} data-sounding='row' role='presentation'>
              <span aria-hidden='true' class={PARTS.number()} data-sounding='number'>{numbered(index)}</span>
              {rung}
            </li>
          ))}
      </ol>
      <p class={PARTS.datum()} data-sounding='datum'>Datum · read upward</p>
    </div>
  )
}
