// @vitest-environment happy-dom
import { mount }                                   from '@vue/test-utils'
import { type MockInstance, describe, expect, vi } from 'vitest'

import { DEPTHS }       from '../../../../../../docs/.vitepress/lib/shared/front/contours/schemas.ts'
import { Contours }     from '../../../../../../docs/.vitepress/theme/components/front/contours/contours.tsx'
import { asking, test } from '../../../../common/harness/mounting.ts'

const scrolling = (spy: MockInstance): boolean => spy.mock.calls.some(([name]) => name === 'scroll')

/**
 * The water on an empty page, for a reader whose own setting says `wanted`.
 */
const water = async (wanted: 'no-preference' | 'reduce' = 'no-preference') => {
  await asking(wanted)
  const frames   = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
  const cancel   = vi.spyOn(window, 'cancelAnimationFrame')
  const listen   = vi.spyOn(window, 'addEventListener')
  const unlisten = vi.spyOn(window, 'removeEventListener')
  const drawn    = mount(Contours)

  return { cancel, drawn, frames, listen, paths: drawn.findAll('path'), unlisten }
}

describe('the water at the foot of the splash', () => {
  test('draws one line per contour the plate declares', async () => {
    expect((await water()).paths).toHaveLength(DEPTHS.lines)
  })

  test('picks the shallowest line out from the rest in the link color', async () => {
    const [first, second] = (await water()).paths
    expect(first!.attributes('stroke')).toBe('var(--tm-link)')
    expect(second!.attributes('stroke')).toBe('var(--tm-toronto-pale)')
  })

  test('sets every line on a declared opacity', async () => {
    expect((await water()).paths.filter(one => !one.attributes('opacity')!.startsWith('var(--tm-opacity-')))
      .toStrictEqual([])
  })

  test('draws the resting frame before anything moves, so the water is there on first paint', async () => {
    expect((await water('reduce')).paths.filter(one => !one.attributes('d')!.startsWith('M'))).toStrictEqual([])
  })

  test.each([
    { started: false, wanted: 'reduce' },
    { started: true,  wanted: 'no-preference' }
  ] as const)('starts a clock only where motion is welcome ($wanted)', async ({ started, wanted }) => {
    const { frames, listen } = await water(wanted)
    expect(frames.mock.calls.length > 0).toBe(started)
    expect(scrolling(listen)).toBe(started)
  })

  test('writes each frame straight onto the lines it rendered', async () => {
    const { frames, paths } = await water()
    const rested            = paths.map(one => one.attributes('d'))
    for (const time of [6_000, 6_050]) frames.mock.calls.slice().forEach(([run]) => run(time))
    expect(paths.filter((one, index) => one.attributes('d') === rested[index])).toStrictEqual([])
  })

  test('lets the clock and the scroll go once the page is left', async () => {
    const { cancel, drawn, unlisten } = await water()
    drawn.unmount()
    expect(scrolling(unlisten)).toBe(true)
    expect(cancel).toHaveBeenCalled()
  })

  test('lets the clock and the scroll go once a reader turns on reduced motion', async () => {
    const { cancel, unlisten } = await water()
    await asking('reduce')
    expect(scrolling(unlisten)).toBe(true)
    expect(cancel).toHaveBeenCalled()
  })
})
