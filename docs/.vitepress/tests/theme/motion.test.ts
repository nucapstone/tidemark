// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { defineComponent, h }   from 'vue'

import { useDriven }    from '../../theme/motion.ts'
import { asking, test } from '../common/mounting.ts'

type Drive = Record<'start' | 'stop', () => void>

const drive = (): Drive => ({ start: vi.fn<() => void>(), stop: vi.fn<() => void>() })

const driven = (given?: Drive) => mount(defineComponent({
  setup() {
    useDriven(() => given)
    return () => h('div')
  }
}))

describe('a drawing on the browser’s clock', () => {
  test.each([
    { started: 1, wanted: 'no-preference' },
    { started: 0, wanted: 'reduce' }
  ] as const)('starts only where motion is welcome ($wanted)', async ({ started, wanted }) => {
    const clock = drive()
    await asking(wanted)
    driven(clock)
    expect(clock.start).toHaveBeenCalledTimes(started)
  })

  test('stops once the drawing is taken off the page', () => {
    const clock = drive()
    driven(clock).unmount()
    expect(clock.stop).toHaveBeenCalledOnce()
  })

  test('holds still while a reader has reduced motion on, and runs again once it is off', async () => {
    const clock = drive()
    driven(clock)
    await asking('reduce')
    expect(clock.stop).toHaveBeenCalledOnce()
    await asking('no-preference')
    expect(clock.start).toHaveBeenCalledTimes(2)
  })

  test('mounts quietly where there is no drawing to drive', () => {
    expect(() => driven().unmount()).not.toThrow()
  })
})
