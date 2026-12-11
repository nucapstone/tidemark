import { Choice }                                            from '@tidemark/kit/controls'
import { percent }                                           from '@tidemark/kit/drawing'
import { useSettled }                                        from '@tidemark/kit/motion'
import { type Ref, type VNode, computed, defineComponent, shallowRef } from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'
import { COLUMNS, LOOK, useColumn, useLayout } from '../../shared/drawn.tsx'

/**
 * The steps no key covers, as Each Step's Key names them, written here since the
 * page's prose is the only place that names them.
 */
const EVERY_RUN: ReadonlySet<string> = new Set(['catalog', 'geoid', 'gnss', 'parts', 'samples'])

/**
 * Every step a key covers that a run naming no step computes, in an order a
 * run can take them, each after everything it reads.
 */
const ORDER = analysis.STEPS
  .map(step => step.name)
  .filter(name => !EVERY_RUN.has(name) && !analysis.named(name))
  .toSorted((one, two) => analysis.above(one).size - analysis.above(two).size || one.localeCompare(two))

/** One change since the first run, by its name and the keyed steps it reaches. */
interface Changed {
  name    : string
  reaches : ReadonlySet<string>
}

/**
 * What the reader can say changed since the first run, each with the keyed
 * steps it reaches: a setting enters the key of each step reading the
 * settings, new passes reach every step built on the parts or the samples, and
 * the key covers every Python file of the package.
 */
const CHOICES: readonly Changed[] = [
  { name: 'Nothing', reaches: new Set() },
  { name: 'A setting', reaches: new Set(['coasts', 'heights', 'selection']) },
  { name: 'New passes', reaches: new Set([...analysis.below('parts'), ...analysis.below('samples')]) },
  { name: 'A Python file', reaches: new Set(ORDER) }
]

/**
 * A change to one keyed step's own code, by that step's name, reaching it and
 * every step built on it as the graph declares them.
 */
const EDITS: ReadonlyMap<string, Changed> = new Map(ORDER.map(name => [name, { name, reaches: analysis.below(name) }]))

/**
 * The drawing's places. A step that computes stands `tall`, one read back is a
 * `sliver`, and the two runs stand `across` apart.
 */
const LAYOUT = {
  narrow : { across: COLUMNS.narrow, column: 120, pad: 12, top: 58, tall: 24, sliver: 4, gap: 4 },
  wide   : { across: COLUMNS.wide, column: 200, pad: 16, top: 58, tall: 24, sliver: 4, gap: 4 }
} as const

type Layout = (typeof LAYOUT)[keyof typeof LAYOUT]

/** How tall the drawing stands at `layout`, the first run's column and the words under the next. */
const heightOf = ({ gap, pad, tall, top }: Layout): number => top + ORDER.length * (tall + gap) + pad + 4

/** One keyed step on the two runs: whether it computes, where it stands on each, and how tall it stands on the next. */
interface Placed {
  computes : boolean
  first    : number
  height   : number
  name     : string
  next     : number
}

const SKETCH = 'One block per computing step, illustrative, not measured. Press a block of the first run to change that step’s code alone. The five steps no key covers compute on every run and are left out, and the steps reading a setting are named by hand.'

const TWEEN = 'duration-settle ease-glide motion-safe:transition-opacity'
const NAMED = 'fill-ink font-numerals text-11 uppercase tracking-0.1'
const COMPUTES = 'fill-toronto-shown/25 stroke-toronto-shown stroke-1.5'
const EDITED   = 'fill-toronto-shown/50 stroke-ink stroke-2'
const STEP     = 'absolute cursor-pointer rounded-3 duration-hover hover:wash-ink/8 focus-visible:focus-ring motion-safe:transition-colors'

/**
 * Where each keyed step stands on the two runs after a change reaching
 * `reaches`, the next run stacking each step's block or sliver after the last.
 */
const placedOf = (reaches: ReadonlySet<string>, { gap, sliver, tall, top }: Layout): Placed[] => {
  let next = top
  return ORDER.map((name, index) => {
    const computes = reaches.has(name)
    const height   = computes ? tall : sliver
    const at       = { computes, first: top + index * (tall + gap), height, name, next }
    next += height + gap
    return at
  })
}

/**
 * The keyed steps with the next run's places taken from `shown`, the stack's
 * top and height of each step in turn as they glide.
 */
const glidedOf = (placed: readonly Placed[], shown: readonly number[]): Placed[] =>
  placed.map((one, index) => ({ ...one, height: shown[2 * index + 1]!, next: shown[2 * index]! }))

/**
 * The two runs side by side, every keyed step a block on the first, a block or
 * a sliver on the next, and a ribbon joining each across the two.
 */
const drawingOf = (layout: Layout, placed: readonly Placed[], picked: Changed): VNode => {
  const { across, column, pad, tall } = layout
  const [left, right] = [pad, across - pad - column]
  const middle  = across / 2
  const counted = placed.filter(one => one.computes).length
  const ends    = placed.at(-1)!
  return (
    <svg aria-label={`The first run computes all ${ORDER.length} keyed steps, and the next run computes ${counted} and reads the rest back`} class={LOOK.drawing()} role='img' viewBox={`0 0 ${across} ${heightOf(layout)}`}>
      <text class={LOOK.label()} x={left} y={24}>First run</text>
      <text class={LOOK.value()} x={left} y={44}>{`${ORDER.length} compute`}</text>
      <text class={LOOK.label()} x={right} y={24}>Next run</text>
      <text class={LOOK.value()} x={right} y={44}>{`${counted} compute`}</text>
      {placed.map(({ computes, first, height, next }) => (
        <path
          class={computes ? 'fill-toronto-shown/25' : 'fill-ink/6'}
          d={`M${left + column} ${first} C${middle} ${first} ${middle} ${next} ${right} ${next} V${next + height} C${middle} ${next + height} ${middle} ${first + tall} ${left + column} ${first + tall} Z`}
        />
      ))}
      {placed.map(({ first, name }) => [
        <rect class={EDITS.get(name) === picked ? EDITED : COMPUTES} height={tall} rx={3} width={column} x={left} y={first} />,
        <text class={NAMED} dy='0.35em' x={left + 8} y={first + tall / 2}>{name}</text>
      ])}
      {placed.map(({ computes, height, name, next }) => [
        <rect class={computes ? COMPUTES : 'fill-quiet/50 stroke-none'} height={height} rx={computes ? 3 : 2} width={column} x={right} y={next} />,
        <text class={[TWEEN, NAMED, computes ? 'opacity-100' : 'opacity-0']} dy='0.35em' x={right + 8} y={next + tall / 2}>{name}</text>
      ])}
      <text class={LOOK.label()} x={right} y={ends.next + ends.height + 18}>{`${ORDER.length - counted} read back`}</text>
    </svg>
  )
}

/**
 * A button over each block of the first run, placed by its share of the
 * drawing, which marks that step's code changed and, pressed again, clears it
 * back to the choice the row last held.
 */
const stepsOf = (layout: Layout, placed: readonly Placed[], edited: Ref<Changed | undefined>): VNode[] => {
  const [across, down] = [layout.across, heightOf(layout)]
  return placed.map(({ first, name }) => {
    const edit = EDITS.get(name)!
    return (
      <button
        aria-label={`Change ${name}`}
        aria-pressed={edited.value === edit}
        class={STEP}
        onClick={() => { edited.value = edited.value === edit ? undefined : edit }}
        style={{ height: percent(layout.tall / down), left: percent(layout.pad / across), top: percent(first / down), width: percent(layout.column / across) }}
        type='button'
      />
    )
  })
}

/**
 * The choices of what changed since the first run, one pressed at a time.
 */
const choicesOf = (choice: Choice<Changed>): VNode => (
  <div class='flex flex-wrap items-center gap-8'>
    <span class='caps text-quiet'>Then change</span>
    <div aria-label='What changed since the first run' class='contents' {...choice.group}>
      {CHOICES.map(changed => (
        <label class={LOOK.press()} {...choice.option(changed)}>{choice.radio(changed)}{changed.name}</label>
      ))}
    </div>
  </div>
)

/**
 * The first run computes every keyed step, a full column of blocks. Beside it
 * the next run, after what the reader says changed: a step the change reaches
 * keeps its block, and a step read back shrinks to a sliver, so the next run's
 * length is how much the change cost. A press on a block of the first run
 * changes that step's code alone, and the row of choices then stands with
 * none pressed until a second press on the block returns it. Ribbons join
 * each step across the two runs.
 */
export const KeyRecompute = defineComponent({
  name: 'KeyRecompute',

  setup() {
    const { box, narrow } = useColumn()
    const chosen = shallowRef(CHOICES[1]!)
    const edited = shallowRef<Changed>()
    const picked = computed({
      get : () => edited.value ?? chosen.value,
      set : (changed: Changed) => { edited.value = undefined; chosen.value = changed }
    })
    const choice = new Choice(picked, CHOICES)
    const layout = useLayout(LAYOUT, narrow)
    const placed = computed(() => placedOf(picked.value.reaches, layout.value))
    const shown  = useSettled(() => placed.value.flatMap(({ height, next }) => [next, height]))
    const glided = computed(() => glidedOf(placed.value, shown.value))

    return (): VNode => (
      <figure class={LOOK.base()} ref={box}>
        {choicesOf(choice)}
        <div class={LOOK.plate()}>
          {drawingOf(layout.value, glided.value, picked.value)}
          {stepsOf(layout.value, placed.value, edited)}
        </div>
        <p class={LOOK.sketch()}>{SKETCH}</p>
      </figure>
    )
  }
})
