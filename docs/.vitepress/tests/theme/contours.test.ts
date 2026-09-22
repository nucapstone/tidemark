// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createApp }                from 'vue'

import { DEPTHS }   from '../../lib/shared/schemas.ts'
import { Contours } from '../../theme/components/contours.ts'

const mount = (reduced = false) => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: reduced } as MediaQueryList)
  const frames   = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
  const cancel   = vi.spyOn(window, 'cancelAnimationFrame')
  const listen   = vi.spyOn(window, 'addEventListener')
  const unlisten = vi.spyOn(window, 'removeEventListener')
  const host     = document.createElement('div')
  const app      = createApp(Contours)
  app.mount(host)

  return { app, cancel, frames, host, listen, paths: [...host.querySelectorAll('path')], unlisten }
}

const scrolling = (spy: { mock: { calls: unknown[][] } }): boolean => spy.mock.calls.some(([name]) => name === 'scroll')

describe('the water at the foot of the splash', () => {
  it('draws one line per contour the plate declares', () => {
    expect(mount().paths).toHaveLength(DEPTHS.lines)
  })

  // The shallowest line keeps the project's own blue, and the rest fall back behind it.
  it('picks the shallowest line out from the rest in the brand color', () => {
    const [first, second] = mount().paths
    expect(first!.getAttribute('stroke')).toBe('var(--tm-toronto)')
    expect(second!.getAttribute('stroke')).toBe('var(--tm-toronto-pale)')
  })

  it('draws the resting frame before anything moves, so the water is there on first paint', () => {
    expect(mount(true).paths.every(one => one.getAttribute('d')!.startsWith('M'))).toBe(true)
  })

  // The only difference between the two is whether the reader has asked for stillness.
  it.each([
    { reduced: true,  started: false },
    { reduced: false, started: true  }
  ])('starts a clock only where motion is welcome (reduced: $reduced)', ({ reduced, started }) => {
    const { frames, listen } = mount(reduced)
    expect(frames.mock.calls.length > 0).toBe(started)
    expect(scrolling(listen)).toBe(started)
  })

  // A page left behind keeps no clock running, which a route change would otherwise leave ticking.
  it('lets the clock and the scroll go once the page is left', () => {
    const { app, cancel, unlisten } = mount()
    app.unmount()
    expect(scrolling(unlisten)).toBe(true)
    expect(cancel).toHaveBeenCalled()
  })
})
