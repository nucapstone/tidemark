import { vi } from 'vitest'

import type * as dated from '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { TRACES }      from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'

/**
 * The schedule module, as the modules a case loads import it.
 */
const SCHEDULE = '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'

/**
 * Loads `modules` fresh over a schedule whose dated cycles end one before
 * the last cycle any pass pairs in, so that cycle falls past the schedule.
 */
export async function pastSchedule<T>(modules: () => Promise<T>): Promise<T> {
  vi.doMock(SCHEDULE, async original => {
    const real = await original<typeof dated>()
    return { ...real, CYCLES: real.CYCLES.slice(0, Math.max(...TRACES.map(trace => trace.cycle)) - 1) }
  })
  vi.resetModules()
  try {
    await import('../../../../docs/.vitepress/lib/shared/schedule/schedule.ts')
    return await modules()
  } finally {
    vi.doUnmock(SCHEDULE)
    vi.resetModules()
  }
}
