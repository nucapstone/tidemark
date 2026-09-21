import { afterEach, describe, expect, vi } from 'vitest'

import { DEPTHS }                                      from '../../lib/shared/contours.ts'
import { Contours }                                    from '../../theme/components/contours.ts'
import { mounted, test, through, type Rendered } from '../common/mounting.ts'

/**
 * The work the component registers for mount time, captured rather than run,
 * since a component driven through its setup alone has no instance for Vue to
 * mount and `onMounted` would otherwise be dropped with a warning.
 */
const hooks = vi.hoisted(() => ({
  mounted   : undefined as (() => void) | undefined,
  unmounted : undefined as (() => void) | undefined
}))

vi.mock('vue', async original => {
  const vue = await original<typeof import('vue')>()
  return {
    ...vue,
    onMounted   : (run: () => void) => { hooks.mounted = run },
    onUnmounted : (run: () => void) => { hooks.unmounted = run }
  }
})

/** A window the backdrop can read, which a plain runtime does not provide. */
const window = (reduced: boolean) => ({
  addEventListener      : vi.fn<(name: string, run: () => void, held?: object) => void>(),
  cancelAnimationFrame  : vi.fn<(frame: number) => void>(),
  innerHeight           : 800,
  matchMedia            : () => ({ matches: reduced }),
  removeEventListener   : vi.fn<(name: string, run: () => void) => void>(),
  requestAnimationFrame : vi.fn<(run: (now: number) => void) => number>(),
  scrollY               : 0
})

const drawn = (): Rendered => mounted(Contours, {}, {}).draw()

const paths = (node: Rendered): Rendered[] => through(node).filter(one => one.type === 'path')

afterEach(() => {
  hooks.mounted = undefined
  hooks.unmounted = undefined
})

describe('the water at the foot of the splash', () => {
  test('draws one line per contour the plate declares', () => {
    expect(paths(drawn())).toHaveLength(DEPTHS.lines)
  })

  // The shallowest line keeps the project's own blue, and the rest fall back behind it.
  test('picks the shallowest line out from the rest in the brand color', () => {
    const [first, second] = paths(drawn())
    expect(first!.props.stroke).toBe('var(--tm-toronto)')
    expect(second!.props.stroke).toBe('var(--tm-toronto-pale)')
  })

  test('draws the resting frame before anything moves, so the water is there on first paint', () => {
    expect(paths(drawn()).every(one => String(one.props.d).startsWith('M'))).toBe(true)
  })

  // The only difference between the two is whether the reader has asked for stillness.
  test.each([
    { reduced: true,  started: false },
    { reduced: false, started: true  }
  ])('starts a clock only where motion is welcome (reduced: $reduced)', ({ reduced, started }) => {
    const view = window(reduced)
    vi.stubGlobal('window', view)
    drawn()
    hooks.mounted!()
    expect(view.requestAnimationFrame.mock.calls.length > 0).toBe(started)
    expect(view.addEventListener.mock.calls.length > 0).toBe(started)
  })

  // A page left behind keeps no clock running, which a route change would otherwise leave ticking.
  test('lets the clock and the scroll go once the page is left', () => {
    const view = window(false)
    vi.stubGlobal('window', view)
    drawn()
    hooks.mounted!()
    hooks.unmounted!()
    expect(view.removeEventListener).toHaveBeenCalledWith('scroll', expect.any(Function))
    expect(view.cancelAnimationFrame).toHaveBeenCalled()
  })
})
