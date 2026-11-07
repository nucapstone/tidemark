import { Reach, everyValue, inline }             from '@tidemark/kit/chrome'
import { Stack }                                 from '@tidemark/kit/controls'
import { fixed, flag }                           from '@tidemark/kit/drawing'
import { type UseClipboardReturn, useClipboard } from '@vueuse/core'
import { tv }                                    from 'tailwind-variants/lite'
import { useData }                               from 'vitepress'
import { type VNode, defineComponent, ref }      from 'vue'

import { type Step, stepsOf }     from '../../../lib/shared/data/clone.ts'
import { CLONE_KEY, type Cloned } from '../../../lib/shared/site/content-schemas.ts'
import { Shelf }                  from './shelf.tsx'

/**
 * The parts of the clone's foot: its name and the step shown, the stones on
 * one track sunk into the clone with a fill gliding along it to the middle of
 * the step shown, and the panel beneath fading to that step's commands, each a
 * chip a reader copies with one press, and to what the step fills. A stone
 * lifts under the pointer, the stones before the one shown tick their numbers
 * in the link, and the one shown stands raised off the track. On a phone each
 * stone sets its number over a two-line title.
 */
const PARTS = tv({
  slots: {
    caps   : 'caps text-ink',
    count  : 'font-numerals text-13/1.4 font-400 text-quiet tabular-nums',
    fills  : 'm-0 text-15 leading-1.5 text-quiet',
    foot   : 'grid gap-12 px-2 pt-14 pb-2',
    named  : 'm-0 flex items-baseline gap-12',
    panel  : '*:content-start',
    prompt : 'font-numerals text-13 leading-1 font-500 text-link',
    runs   : 'm-0 flex flex-wrap gap-6',
    step   : 'grid gap-8 px-6',
    tick   : 'size-14 fill-none stroke-current',

    copy: [
      'group inline-flex min-h-32 max-w-full cursor-pointer items-center gap-8 rounded-8 bg-page pr-8 pl-11 text-left',
      'text-ink inset-ring-1 inset-ring-rule hover:ground-link/5 motion-safe:transition motion-safe:duration-hover',
      'hover:inset-ring-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link'
    ],

    fill: [
      'absolute inset-y-4 left-4 rounded-pill wash-link/18 motion-safe:transition-all motion-safe:duration-settle',
      '@max-600:rounded-12'
    ],

    mark: [
      'inline-flex text-quiet opacity-60 *:stroke-1.3 motion-safe:transition motion-safe:duration-hover',
      'group-hover:text-link group-hover:opacity-100 group-data-copied:text-link group-data-copied:opacity-100'
    ],

    number: [
      'grid size-28 flex-none place-items-center rounded-pill font-numerals text-12.5/1 font-500',
      '*:stroke-1.8 motion-safe:transition motion-safe:duration-fade'
    ],

    run: 'bg-transparent p-0 text-13 wrap-anywhere text-ink',

    stone: [
      'relative flex h-40 min-w-0 cursor-pointer items-center gap-9 rounded-pill pr-14 pl-6 motion-safe:transition-all',
      'hover:-translate-y-1 hover:text-ink focus-visible:outline-2 motion-safe:duration-hover',
      'focus-visible:outline-offset-2 focus-visible:outline-link @max-600:h-78 @max-600:flex-col',
      '@max-600:justify-center @max-600:gap-4 @max-600:rounded-12 @max-600:px-4 @max-600:py-6'
    ],

    title: [
      'truncate font-title text-15/1.2 font-400 @max-600:text-center @max-600:text-12.5',
      '@max-600:leading-1.15 @max-600:text-balance @max-600:whitespace-normal'
    ],

    track: [
      'relative grid grid-cols-counted gap-8 rounded-pill raised-link/7 p-4 shadow-trough @max-600:gap-4',
      '@max-600:rounded-16'
    ]
  },

  variants: {
    at: {
      ahead : { number: 'bg-page text-quiet inset-ring-1.5 inset-ring-rule', stone: 'text-quiet' },
      now   : { number: 'bg-link text-page', stone: 'bg-raised text-ink shadow-stone' },
      past  : { number: 'bg-link text-page', stone: 'text-ink' }
    }
  }
})

/**
 * The mark a command's chip shows at rest, two sheets to copy from.
 */
const copying = (): VNode => (
  <svg aria-hidden='true' class={PARTS().tick()} stroke-linecap='round' stroke-linejoin='round' viewBox='0 0 14 14'>
    <rect height='7' rx='1.6' width='7' x='4.5' y='4.5' />
    <path d='M9.5 4.5V3.6A1.1 1.1 0 0 0 8.4 2.5H3.6A1.1 1.1 0 0 0 2.5 3.6v4.8A1.1 1.1 0 0 0 3.6 9.5h.9' />
  </svg>
)

/**
 * The tick a chip shows once it has copied, and a stone once the clone shown
 * is past it.
 */
const ticked = (): VNode => (
  <svg aria-hidden='true' class={PARTS().tick()} stroke-linecap='round' stroke-linejoin='round' viewBox='0 0 14 14'>
    <path d='M3.2 7.4 5.8 10l5-6' />
  </svg>
)

/**
 * One command as a chip a reader copies with one press, which ticks once it
 * has copied.
 */
function chip(run: string, clipboard: UseClipboardReturn<false>): VNode {
  const copied = clipboard.copied.value && clipboard.text.value === run
  return (
    <button
      aria-label={`Copy ${run}`}
      class={PARTS().copy()}
      data-copied={flag(copied)}
      onClick={() => { void clipboard.copy(run) }}
      type='button'
    >
      <span aria-hidden='true' class={PARTS().prompt()}>$</span>
      <code class={PARTS().run()}>{run}</code>
      <span class={PARTS().mark()}>{copied ? ticked() : copying()}</span>
    </button>
  )
}

/**
 * The clone's foot: its name and the step shown, the stones on one track with
 * a fill gliding along it to the middle of the step shown, and the panel
 * beneath fading to that step's commands and what it fills.
 */
const foot = (steps: readonly Step[], stepping: Reach<number>, clipboard: UseClipboardReturn<false>): VNode => (
  <div class={PARTS().foot()}>
    <p class={PARTS().named()}>
      <span class={PARTS().caps()}>Fresh clone</span>
      <span class={PARTS().count()}>{`Step ${stepping.shown.value + 1} of ${steps.length}`}</span>
    </p>
    <div aria-label='How far along the clone is shown' class={PARTS().track()} role='group' style={{ '--tm-count': steps.length }}>
      <span
        aria-hidden='true'
        class={PARTS().fill()}
        style={{
          width: `calc((100% - var(--tm-space-8)) * ${fixed((stepping.shown.value + 0.5) / steps.length, 4)})`
        }}
      />
      {steps.map((step, index) => stone(step, index, stepping))}
    </div>
    <Stack class={PARTS().panel()} shown={stepping.shown.value}>
      {{
        default: () => steps.map((step, index) => (
          <div class={PARTS().step()} key={index}>
            <p class={PARTS().runs()}>{step.runs.map(run => chip(run, clipboard))}</p>
            <p class={PARTS().fills()}>{inline(`${step.fills}.`)}</p>
          </div>
        ))
      }}
    </Stack>
  </div>
)

/**
 * The stone for one step, its number, or a tick once the clone shown is past
 * it, beside its title. Pressing it keeps the clone at its step, and pointing
 * at it or focusing it previews that step.
 */
function stone(step: Step, index: number, stepping: Reach<number>): VNode {
  const shown = stepping.shown.value
  const parts = PARTS({ at: index < shown ? 'past' : index === shown ? 'now' : 'ahead' })
  return (
    <button {...stepping.marks(index)} aria-current={index === shown ? 'step' : undefined} class={parts.stone()}>
      <span aria-hidden='true' class={parts.number()}>{index < shown ? ticked() : String(index + 1)}</span>
      <span class={parts.title()}>{step.title}</span>
    </button>
  )
}

/**
 * The Data overview's figure of a fresh clone filled step by step, the
 * steps as stones on one track under the clone: a fill glides along the track
 * to the step a reader points at, the clone above fills as far as that step
 * while they point, and a panel beneath the track fades to the step's
 * commands, each a chip a reader copies with one press, and to what the step
 * fills. Pressing a stone keeps the clone there. The overview's table of the
 * data the project keeps, which the figure stands over, stays folded shut
 * beneath it.
 */
export const FreshClone = defineComponent({
  name: 'FreshClone',

  setup(_props, { slots }) {
    const { frontmatter } = useData()
    const cloned          = frontmatter.value[CLONE_KEY] as Cloned
    const steps           = stepsOf(cloned.clone)
    const stepping        = new Reach(ref(steps.length - 1))
    const clipboard       = useClipboard({ legacy: true })
    return () => (
      <div>
        <Shelf blocks={cloned.blocks} fetched={steps[stepping.shown.value]!.holds}>
          {{ default: () => [foot(steps, stepping, clipboard)] }}
        </Shelf>
        {everyValue(slots.default)}
      </div>
    )
  }
})
