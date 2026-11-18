import { Choice }                                        from '@tidemark/kit/controls'
import { tv }                                            from 'tailwind-variants/lite'
import { type FunctionalComponent, type Ref, type VNode } from 'vue'

import { downloadOf }      from '../../../lib/shared/reproduce/releases.ts'
import type { Replayable } from '../../../lib/shared/sandbox/schemas.ts'

/**
 * The release a reader picks to replay, and the radio group that writes it.
 */
export interface Picked {
  choice  : Choice<string>
  release : Readonly<Ref<Replayable>>
  tag     : Ref<string>
}

/**
 * Which of the two sites a replay serves: the release's own, or the rebuild.
 */
export type Side = 'rebuild' | 'release'

/**
 * A chip's tone: the water's for a figure, the apricot's for a platform's own
 * step, or the rule's.
 */
type Tone = 'plain' | 'warm' | 'water'

/**
 * The wash a figure the pick of a release changes flashes as it changes.
 */
export const CHANGED = 'rounded-3 motion-safe:animate-pick-changed'
/**
 * A small chip in the mono small capitals, washed in its tone's tint, with a
 * mark before its words.
 */
const CHIP = tv({
  base: 'inline-flex min-h-24 items-center gap-6 rounded-pill border px-8 py-2 caps leading-1.5 '
      + 'whitespace-nowrap',

  variants: {
    tone: {
      plain : 'border-rule bg-transparent text-quiet',
      warm  : 'edge-apricot-shown/45 ground-apricot-shown/16 text-apricot-text',
      water : 'edge-toronto-shown/45 ground-toronto-shown/16 text-link'
    }
  }
})
/**
 * The pieces of the release picker: its caption, its row of chips, and each
 * chip holding its check and its tag.
 */
const PICKER = tv({
  slots: {
    check   : 'size-12 fill-none stroke-current stroke-2 opacity-35 group-on:opacity-100 '
            + 'motion-safe:transition-opacity '
            + 'motion-safe:duration-hover motion-safe:ease-glide',
    chip    : 'group relative inline-grid min-h-32 cursor-pointer grid-cols-2 items-center gap-x-6 '
            + 'rounded-pill border '
            + 'border-rule bg-page py-4 pr-14 pl-10 text-quiet hover:border-link on:border-link '
            + 'on:ground-link/12 '
            + 'data-focus-visible:focus-ring motion-safe:transition-colors motion-safe:duration-hover '
            + 'on:text-link '
            + 'motion-safe:ease-glide',
    chips   : 'flex flex-wrap gap-8',
    label   : 'caps leading-1.5 text-quiet',
    picker  : 'flex flex-wrap items-center gap-x-12 gap-y-8',
    tag     : 'font-numerals text-15/1.3 font-600'
  }
})
/**
 * The platforms the set-up step runs the same on.
 */
const PLATFORMS = ['macOS', 'Linux', 'WSL'] as const
/**
 * The address each site of a replay serves on, as the replay prints it.
 */
export const PORTS = {
  rebuild : '127.0.0.1:4174',
  release : '127.0.0.1:4173'
} as const satisfies Record<Side, string>
/**
 * The pieces of the compass rose a chart sets in its corner: its rings, its
 * arms, and its north arm filled in the water's color.
 */
const ROSE = tv({
  slots: {
    arm   : 'fill-page stroke-grid stroke-1 dark:stroke-ground',
    inner : 'dash-rule',
    north : 'fill-toronto-shown',
    ring  : 'pen-grid stroke-1 dark:stroke-ground',
    rose  : 'absolute top-16 right-16 size-56 @min-1000:top-24 @min-1000:right-32'
  }
})
/**
 * A mention of either site, in ink after a dot of that site's color.
 */
const WHO = tv({
  base: 'font-600 whitespace-nowrap text-ink before:mr-em-0.4 before:inline-block before:size-em-0.5 '
      + 'before:rounded-pill before:align-em-0.05',

  variants: {
    side: {
      rebuild : 'before:bg-celadon-shown',
      release : 'before:bg-toronto-shown'
    }
  }
})

/**
 * The mark a chip sets before its words: a dot, a benchmark disk, or a
 * download arrow.
 */
const Glyph: FunctionalComponent<{ kind: 'disk' | 'dot' | 'down' }> = ({ kind }) => (
  <svg aria-hidden='true' class='size-12 flex-none fill-current' viewBox='0 0 12 12'>
    {kind === 'dot' ? <circle cx={6} cy={6} r={3} /> : null}
    {kind === 'disk'
      ? (
        <g class='fill-none stroke-current stroke-1.5'>
          <circle cx={6} cy={6} r={4.6} />
          <path d='M6 1v2.4M6 8.6V11M1 6h2.4M8.6 6H11' />
        </g>
      )
      : null}
    {kind === 'down'
      ? <path class='fill-none stroke-current stroke-1.5' d='M6 1.5v7M3 5.8 6 8.8l3-3M2 10.6h8' />
      : null}
  </svg>
)

/**
 * A chip's words after its mark, a dot, a benchmark disk, or a download arrow,
 * or none.
 */
export const Chip: FunctionalComponent<{ glyph?: 'disk' | 'dot' | 'down' | 'none', tone?: Tone }> =
  ({ glyph = 'dot', tone = 'plain' }, { slots }) => (
    <span class={CHIP({ tone })}>
      {glyph === 'none' ? null : <Glyph kind={glyph} />}
      <span>{slots.default?.()}</span>
    </span>
  )

/**
 * The chips naming what a replay of `release` costs: its download, read from
 * the release's own assets, the disk the clone and its rebuild take, and the
 * time the replay runs.
 */
export const Costs: FunctionalComponent<{ picked: Picked }> = ({ picked }) => (
  <p class='m-0 flex flex-wrap items-center gap-6'>
    <Chip glyph='down' tone='water'>
      <span class={CHANGED} key={picked.tag.value}>{downloadOf(picked.release.value)}</span> to download
    </Chip>
    <Chip glyph='disk'>About 12.7 GiB of disk</Chip>
    <Chip glyph='dot'>About 9 minutes</Chip>
  </p>
)

/**
 * The platforms the set-up step runs the same on, as a row of chips after a
 * caption.
 */
export const Platforms: FunctionalComponent = () => (
  <p class='m-0 flex flex-wrap items-center gap-6'>
    <span class='caps leading-1.5 text-quiet'>Same on</span>
    {PLATFORMS.map(platform => <Chip glyph='none'>{platform}</Chip>)}
  </p>
)

/**
 * The releases a replay can rebuild as chips a reader picks one of, each
 * holding its radio and its tag.
 */
export const Releases: FunctionalComponent<{ picked: Picked, replayable: readonly Replayable[] }> =
  ({ picked, replayable }) => {
    const parts = PICKER()
    return (
      <div class={parts.picker()}>
        <span class={parts.label()}>Release to replay</span>
        <div {...picked.choice.group} aria-label='Release to replay' class={parts.chips()}>
          {replayable.map(({ tag }) => (
            <label {...picked.choice.option(tag)} class={parts.chip()}>
              {picked.choice.radio(tag)}
              <svg aria-hidden='true' class={parts.check()} viewBox='0 0 12 12'>
                <path d='M2.5 6.4 5 8.8l4.5-5.3' />
              </svg>
              <span class={parts.tag()}>{tag}</span>
            </label>
          ))}
        </div>
      </div>
    )
  }

/**
 * A compass rose as a chart sets one in its corner, its north arm filled.
 */
export const Rose: FunctionalComponent = () => {
  const parts = ROSE()
  return (
    <svg aria-hidden='true' class={parts.rose()} viewBox='0 0 64 64'>
      <circle class={parts.ring()} cx={32} cy={32} r={27} />
      <circle class={[parts.ring(), parts.inner()]} cx={32} cy={32} r={21} />
      <path class={parts.arm()} d='M32 4 L36 32 L32 60 L28 32 Z' />
      <path class={parts.arm()} d='M4 32 L32 28 L60 32 L32 36 Z' />
      <path class={parts.north()} d='M32 4 L36 32 L28 32 Z' />
    </svg>
  )
}

/**
 * A mention of the site `side` names.
 */
export const Who: FunctionalComponent<{ side: Side }> = ({ side }, { slots }) =>
  <span class={WHO({ side })}>{slots.default?.()}</span>

/**
 * Words set in bold, as each term a step asks the reader to act on is.
 */
export const bold = (text: string): VNode => <strong class='font-600 text-ink'>{text}</strong>

/**
 * Words set as code, as a command or a file a step names is.
 */
export const code = (text: string): VNode => <code>{text}</code>
