// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'
import { defineComponent, h }   from 'vue'

import { useDriven }     from '../../theme/motion.ts'
import { mounted, test } from '../common/mounting.ts'

const driven = (drive?: { start: () => void, stop: () => void }, reduced = false) => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: reduced } as MediaQueryList)
  return mounted(defineComponent({
    setup() {
      useDriven(() => drive)
      return () => h('div')
    }
  }))
}

describe('a drawing on the browser’s clock', () => {
  test.each([
    { reduced: false, started: 1 },
    { reduced: true,  started: 0 }
  ])('starts only where motion is welcome (reduced: $reduced)', ({ reduced, started }) => {
    const drive = { start: vi.fn<() => void>(), stop: vi.fn<() => void>() }
    driven(drive, reduced)
    expect(drive.start).toHaveBeenCalledTimes(started)
  })

  test('stops once the drawing is taken off the page', () => {
    const drive = { start: vi.fn<() => void>(), stop: vi.fn<() => void>() }
    driven(drive).unmount()
    expect(drive.stop).toHaveBeenCalledOnce()
  })

  test('mounts quietly where there is no drawing to drive', () => {
    expect(() => driven().unmount()).not.toThrow()
  })
})
