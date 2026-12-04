// @vitest-environment happy-dom
import { afterAll, describe, expect, test, vi } from 'vitest'

import { Springs, useSprung } from '../../../../../docs/.vitepress/theme/components/findings/springs.ts'

const frames = vi.hoisted(() => ({ callback: undefined as undefined | ((frame: { delta: number }) => void), pause: vi.fn<() => void>(), resume: vi.fn<() => void>() }))

vi.hoisted(() => vi.resetModules())
vi.mock('@vueuse/core', () => ({
  useRafFn: (callback: (frame: { delta: number }) => void) => {
    frames.callback = callback
    return { pause: frames.pause, resume: frames.resume }
  }
}))

// A worker shares its modules across files, so the mock, which stands in for the whole package, and each module
// bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('@vueuse/core')
  vi.resetModules()
})

describe('the springs of one drawing', () => {
  test('starts a new key at its target and a known one where it stands', () => {
    const springs = new Springs()
    springs.aim('a', 5, 2)
    expect(springs.at('a')).toBe(5)
    springs.step(16)
    springs.aim('a', 9, 2)
    expect(springs.at('a')).toBe(5)
  })

  test('reads the fallback of a key with no spring, and 0 with none given', () => {
    const springs = new Springs()
    expect([springs.at('none'), springs.at('none', 3)]).toStrictEqual([0, 3])
  })

  test('lands each key named, or every one, at its target', () => {
    const springs = new Springs()
    springs.aim('a', 5, 2)
    springs.aim('b', 7, 2)
    springs.step(16)
    springs.aim('a', 1, 2)
    springs.aim('b', 2, 2)
    springs.land(['a', 'missing'])
    expect([springs.at('a'), springs.at('b')]).not.toStrictEqual([1, 2])
    expect(springs.at('a')).toBe(1)
    springs.land()
    expect(springs.at('b')).toBe(2)
  })

  test('moves until every spring rests, and does not move on a frame of no time', () => {
    const springs = new Springs()
    springs.aim('a', 0, 4)
    springs.aim('a', 10, 4)
    expect(springs.step(0)).toBe(true)
    expect(springs.at('a')).toBe(0)
    const moving = Array.from({ length: 600 }, () => springs.step(16))
    expect([moving.at(-1), springs.at('a')]).toStrictEqual([false, 10])
  })
})

describe('the springs run on frames', () => {
  test('paints every frame and pauses once nothing moves', () => {
    const paint = vi.fn<() => void>()
    const steer = vi.fn<() => void>()
    const { springs } = useSprung(() => false, paint, steer)
    springs.aim('a', 1, 4)
    springs.aim('a', 2, 4)
    frames.pause.mockClear()
    frames.callback!({ delta: 16 })
    expect([steer.mock.calls.length, paint.mock.calls.length, frames.pause.mock.calls.length]).toStrictEqual([1, 1, 0])
    for (let frame = 0; frame < 600; frame += 1) frames.callback!({ delta: 16 })
    expect(frames.pause).toHaveBeenCalled()
  })

  test('resumes the frames where motion is welcome, and lands at once where it is not', () => {
    const paint = vi.fn<() => void>()
    const moving = useSprung(() => false, paint)
    frames.resume.mockClear()
    moving.go()
    expect(frames.resume).toHaveBeenCalledOnce()
    const still = useSprung(() => true, paint)
    still.springs.aim('a', 1, 4)
    still.springs.aim('a', 4, 4)
    frames.pause.mockClear()
    still.go()
    expect([still.springs.at('a'), paint.mock.calls.length, frames.pause.mock.calls.length]).toStrictEqual([4, 1, 1])
    frames.callback!({ delta: 16 })
  })
})
