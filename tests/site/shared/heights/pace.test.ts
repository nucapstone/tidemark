import { describe, expect, it } from 'vitest'

import { PACE, type Stage, moments } from '../../../../docs/.vitepress/lib/shared/heights/pace.ts'
import * as pass                     from '../../../../docs/.vitepress/lib/shared/heights/pass.ts'

/**
 * The pass reduced under the default settings with `changed` laid over them,
 * as one moment of the widget.
 */
function staged(changed: Partial<pass.Settings>): Stage {
  const settings = { ...pass.DEFAULTS, surfaces: [...pass.DEFAULTS.surfaces], ...changed }
  const chosen   = pass.selected(settings)
  const reduced  = pass.reduced(chosen.usable, settings.reduction, 0)
  return {
    height : reduced.height,
    kept   : new Set(chosen.usable.filter((_, place) => reduced.kept[place])),
    radius : settings.radius,
    usable : new Set(chosen.usable),
    within : new Set(chosen.within)
  }
}

/**
 * The samples `moments` times from `before` to `after`, in the order they go.
 */
const inOrder = (before: Stage, after: Stage): pass.Sample[] =>
  [...moments(before, after)].toSorted(([, one], [, other]) => one - other).map(([sample]) => sample)

/**
 * How far a sample's height lies off the height of `stage`.
 */
const off = (stage: Stage) => (sample: pass.Sample): number => Math.abs(sample.height - stage.height!)

describe('the moment each sample changes', () => {
  it.each([
    { after: { radius: 3000 }, before: {}, pace: PACE.ring, sign: -1, what: 'the ring closing passes the farthest first' },
    { after: {}, before: { radius: 3000 }, pace: PACE.ring, sign: 1, what: 'the ring opening passes the nearest first' },
    { after: { coast: 1000 }, before: {}, pace: PACE.front, sign: 1, what: 'the shore’s front runs out from the gauge' }
  ])('times each sample as $what', ({ after, before, pace, sign }) => {
    const [from, to] = [staged(before), staged(after)]
    const timed      = moments(from, to)
    const order      = inOrder(from, to).map(sample => sign * sample.distance)
    expect(timed.size).toBeGreaterThan(0)
    expect(order).toStrictEqual(order.toSorted((one, other) => one - other))
    expect(Math.max(...timed.values())).toBeLessThanOrEqual(pace)
  })

  it('takes the clipped samples away from the farthest off the height first, and gives them back from the nearest', () => {
    const [median, clipped] = [staged({}), staged({ reduction: 'clipped' })]
    const going  = inOrder(median, clipped).map(off(median))
    const coming = inOrder(clipped, median).map(off(median))
    expect(going).toHaveLength(median.kept.size - clipped.kept.size)
    expect(going).toStrictEqual(going.toSorted((one, other) => other - one))
    expect(coming).toStrictEqual(coming.toSorted((one, other) => one - other))
  })

  it('times nothing between two moments that leave the same samples', () => {
    expect(moments(staged({}), staged({ fewest: 9 })).size).toBe(0)
  })
})
