import { afterAll, describe, expect, it, vi } from 'vitest'

import { centimeters } from '../../../../../docs/.vitepress/lib/shared/common/lengths.ts'
import * as found      from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { traced }      from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/findings.ts'
import { contextOf }   from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { KIT }         from '../../../common/preview/preview.ts'

vi.hoisted(() => vi.resetModules())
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

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('../../../../../docs/.vitepress/lib/shared/findings/traces.ts')
  vi.resetModules()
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
