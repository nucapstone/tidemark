// @vitest-environment happy-dom
import { MOTION_KEY, PAUSED, useDriven, useMotion } from '@tidemark/kit/motion'
import { mount }                                    from '@vue/test-utils'
import { describe, expect, onTestFinished, vi }     from 'vitest'
import { defineComponent, h, nextTick }             from 'vue'

import { asking, holding, test } from '../../common/harness/mounting.ts'

type Drive = Record<'start' | 'stop', () => void>

const drive = (): Drive => ({ start: vi.fn<() => void>(), stop: vi.fn<() => void>() })

const mounting = (setup: () => void) => mount(defineComponent({
  setup() {
    setup()
    return () => h('div')
  }
}))

const driven = (given?: Drive) => mounting(() => { useDriven(() => given) })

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

  test('holds where it stands once the site’s drawings are paused, and plays on '
     + 'once they play again', async () => {
    const clock = drive()
    driven(clock)
    await holding()
    expect(clock.stop).toHaveBeenCalledOnce()
    await holding(false)
    expect(clock.start).toHaveBeenCalledTimes(2)
  })
})

describe('whether the site’s drawings move', () => {
  test.each([
    { paused: false, wanted: 'no-preference' },
    { paused: true,  wanted: 'reduce' }
  ] as const)('follows the reader’s setting until they choose ($wanted)', async ({ paused, wanted }) => {
    await asking(wanted)
    expect([useMotion().paused.value, document.documentElement.hasAttribute(PAUSED)])
      .toStrictEqual([paused, paused])
  })

  test.each([
    { held: true,  kept: 'paused',  wanted: 'no-preference' },
    { held: false, kept: 'playing', wanted: 'reduce'        }
  ] as const)('lets the reader’s choice outrank the setting ($wanted)', async ({ held, kept, wanted }) => {
    await asking(wanted)
    const { paused, toggle } = useMotion()
    toggle()
    await nextTick()
    expect([paused.value, document.documentElement.hasAttribute(PAUSED), localStorage.getItem(MOTION_KEY)])
      .toStrictEqual([held, held, kept])
  })
})

describe('the reader’s stored choice', () => {
  test('waits for the first component asking for it to mount, so a page hydrates '
     + 'as the server rendered it before holding the drawings', async () => {
    localStorage.setItem(MOTION_KEY, 'paused')
    onTestFinished(() => {
      localStorage.removeItem(MOTION_KEY)
      document.documentElement.removeAttribute(PAUSED)
    })
    vi.resetModules()
    const fresh = await import('@tidemark/kit/motion')
    let first: boolean | undefined
    mounting(() => { first = fresh.useMotion().paused.value })
    await nextTick()
    expect([first, fresh.useMotion().paused.value]).toStrictEqual([false, true])
  })
})
