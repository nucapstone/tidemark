// @vitest-environment happy-dom
import { beforeEach, describe, expect, vi } from 'vitest'
import { computed }                         from 'vue'

import { facing, test } from '../../../common/harness/mounting.ts'

/**
 * The pixels each letter takes on the canvas the details are measured on.
 */
const EACH = { width: 9 }
/**
 * The measure under test, imported afresh before each test, so each test
 * meets a module that has listened to no page's faces yet.
 */
let capsWidth: typeof import('../../../../theme/components/findings/key.tsx').capsWidth

/**
 * Stands a canvas in for the one happy-dom lacks, each detail as wide as its
 * letters at `EACH.width` apiece.
 */
const measuring = (): void => {
  const pen = { font: '', measureText: (detail: string) => ({ width: detail.length * EACH.width }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
}

describe('a gauge’s detail measured for the filter', () => {
  beforeEach(async () => {
    vi.resetModules()
    const fresh = await import('../../../../theme/components/findings/key.tsx')
    capsWidth   = fresh.capsWidth
  })

  test('measures the detail again once a face loads, holding no width while the faces load', async () => {
    void facing('loading')
    measuring()
    EACH.width = 9
    const wide = computed(() => capsWidth('No pass pairs'))
    const before = wide.value
    EACH.width = 10
    document.fonts.dispatchEvent(new Event('loadingdone'))
    await Promise.resolve()
    expect([before, wide.value]).toStrictEqual([117, 130])
  })

  test('holds the width it measured once the faces have loaded', () => {
    void facing()
    measuring()
    EACH.width = 9
    const first = capsWidth('2026-09-19')
    EACH.width = 12
    expect([first, capsWidth('2026-09-19'), capsWidth('2026-09-20')]).toStrictEqual([90, 90, 120])
  })
})
