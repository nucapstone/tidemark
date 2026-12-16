import { afterAll, describe, expect, it, vi } from 'vitest'

import { centimeters } from '../../../../../docs/.vitepress/lib/shared/common/lengths.ts'
import * as compare  from '../../../../../docs/.vitepress/lib/shared/comparison/passes.ts'
import * as found      from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { compared, portland, traced } from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/findings.ts'
import { contextOf }   from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { KIT }         from '../../../common/preview/preview.ts'

vi.mock('../../../../../docs/.vitepress/lib/shared/findings/traces.ts', async original => {
  const traces = await original<typeof import('../../../../../docs/.vitepress/lib/shared/findings/traces.ts')>()
  return {
    ...traces,
    tracesAt: (station: string) => {
      const passes = traces.tracesAt(station)
      const middle = traces.median(passes.map(trace => trace.residual))
      return passes.map(trace => Object.assign(structuredClone(trace), { screened: trace.residual > middle }))
    }
  }
})

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('../../../../../docs/.vitepress/lib/shared/findings/traces.ts')
})

describe('the One Gauge, Pass by Pass card', () => {
  it('sets the offset over the passes the screen keeps, as the figure does', () => {
    const traces  = found.tracesAt(found.OPENS_AT)
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    traced([0, 0, 800, 600], context)
    expect(found.offsetOf(traces)).not.toBe(found.median(traces.map(trace => trace.residual)))
    expect(words.mock.calls.map(([content]) => content))
      .toContain(`Offset ${centimeters(found.offsetOf(traces), { signed: true })}`)
  })
})

describe('the Portland, Pass by Pass card', () => {
  it('sets the offset over the passes the screen keeps, as the figure does', () => {
    const traces  = found.tracesAt(found.PORTLAND)
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    portland([0, 0, 800, 600], context)
    expect(words.mock.calls.map(([content]) => content))
      .toContain(`Offset ${centimeters(found.offsetOf(traces), { signed: true })}`)
  })
})

/**
 * The number `name` holds in `rect`, or 1 where it holds none.
 */
const read = (rect: string, name: string): number => Number(new RegExp(`${name}="([\\d.]+)"`, 'u').exec(rect)?.[1] ?? 1)

/**
 * The height and opacity the preview draws a column to for `each`, in a card 600 tall.
 */
const columnOf = (each: compare.Target): number[] => {
  const needed = each.needed(compare.GOAL)
  return [Math.max(1.5, Number((490 * (needed ?? each.at) / compare.MOST).toFixed(2))), needed === null ? 0.3 : 1]
}

describe('the preview of the passes each target needs', () => {
  it('draws a column to each count at the opening goal, faint where the target never settles', () => {
    const rects = [...compared([0, 0, 800, 600], contextOf(KIT)).matchAll(/<rect[^>]*>/gu)].map(each => each[0])
    expect(rects.map(rect => [read(rect, 'height'), read(rect, 'fill-opacity')])).toStrictEqual(compare.TARGET_LIST.map(columnOf))
  })
})
