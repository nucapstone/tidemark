/**
 * Each beat of slide 6 as a reduction of the pass by the heights widget's own
 * helpers, and the moment each sample a beat takes away goes, on the pace the
 * heights widget keeps too.
 */
import { PACE }  from '../../../../.vitepress/lib/shared/heights/pace.ts'
import type * as pass from '../../../../.vitepress/lib/shared/heights/pass.ts'
import { NARRATED }     from '../talk/pass.ts'

/**
 * One beat's reduction of the pass: its settings, the samples within reach,
 * the usable ones, the ones the reduction keeps, the reduction itself, and the
 * moment each sample the beat takes away goes, in seconds from the beat, with
 * those moments sorted.
 */
export interface State {
  kept    : ReadonlySet<pass.Sample>
  leave   : ReadonlyMap<pass.Sample, number>
  leaving : Float64Array
  red     : pass.Reduced
  step    : Pick<pass.Settings, 'coast' | 'radius'> & { reduction: pass.Reduction }
  usable  : ReadonlySet<pass.Sample>
  within  : ReadonlySet<pass.Sample>
}

/**
 * The coast distance `tidemark run` takes by default, which the talk narrows
 * pass 520's samples at from its third beat on.
 */
const { coast } = NARRATED.defaults

/**
 * The settings each beat reduces pass 520's samples with.
 */
const PLAN: readonly State['step'][] = [
  { coast: 0, radius: 10_000, reduction: 'median' },
  { coast: 0, radius: 5000, reduction: 'median' },
  { coast, radius: 5000, reduction: 'median' },
  { coast, radius: 5000, reduction: 'median' },
  { coast, radius: 5000, reduction: 'clipped' },
  { coast, radius: 5000, reduction: 'clipped' }
]

/**
 * Each beat's reduction, as `NARRATED.reductionOf` holds it for the beat's
 * settings, and the moment each sample a beat takes away goes: as the closing
 * reach ring passes it, as a front runs out from the gauge over the samples
 * the coast and surface conditions leave out, or in turn from the median's
 * far tails, all on one even ease.
 */
export function states(): State[] {
  const made = PLAN.map(step => {
    const settings = { ...NARRATED.defaults, ...step, surfaces: [...NARRATED.defaults.surfaces] }
    const chosen   = NARRATED.selected(settings)
    const red      = NARRATED.reductionOf(settings)
    return {
      kept   : new Set(chosen.usable.filter((_, k) => red.kept[k])),
      red,
      step,
      usable : new Set(chosen.usable),
      within : new Set(chosen.within)
    }
  })
  const counted = (state: (typeof made)[number], beat: number): ReadonlySet<pass.Sample> =>
    beat <= 1 ? state.within : state.usable
  return made.map((state, beat) => {
    const before = made[beat - 1]
    const leave  = new Map<pass.Sample, number>()
    if (before && beat <= 2) {
      const [from, to] = [before.step.radius, state.step.radius]
      for (const sample of counted(before, beat - 1)) {
        if (counted(state, beat).has(sample)) continue
        const ring  = PACE.ring * PACE.at((from - sample.distance) / (from - to))
        const front = PACE.front * PACE.at(sample.distance / to)
        leave.set(sample, to < from ? ring : front)
      }
    } else if (before && state.kept.size < before.kept.size) {
      // The clipping beat's samples go the farthest from the median first, at an even pace through them.
      const median = before.red.height
      const gone   = [...before.kept]
        .filter(sample => !state.kept.has(sample))
        .toSorted((one, other) => Math.abs(other.height - median) - Math.abs(one.height - median))
      gone.forEach((sample, k) => leave.set(sample, PACE.clip * PACE.at((k + 0.5) / gone.length)))
    }
    return Object.assign(state, { leave, leaving: Float64Array.from(leave.values()).toSorted() })
  })
}
