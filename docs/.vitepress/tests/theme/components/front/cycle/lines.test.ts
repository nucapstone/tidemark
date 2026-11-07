// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { SETTLING }               from '../../../../../lib/shared/front/cycle/schemas.ts'
import { cycled }                 from '../../../../common/front/widget.ts'
import { asking, resizing, test } from '../../../../common/harness/mounting.ts'

/**
 * The widget laid out and on its way through the next cycle's first pass.
 */
async function running() {
  const lay    = resizing()
  const played = cycled()
  await lay(960)
  await played.run((SETTLING.rings.leave + SETTLING.rings.stagger) / SETTLING.clock.speed + 0.1)
  return played
}

/**
 * The elements the page makes and the drawings it sets whole on each of the
 * browser's next `frames` frames.
 */
function added(run: (seconds: number) => Promise<void>, frames: number): Promise<number[]> {
  const spies = [
    vi.spyOn(document, 'createElement'),
    vi.spyOn(document, 'createElementNS'),
    vi.spyOn(Element.prototype, 'innerHTML', 'set')
  ]
  const made   = (): number => spies.reduce((total, spy) => total + spy.mock.calls.length, 0)
  const onward = async (left: number, before: number): Promise<number[]> => {
    if (left === 0) return []
    await run(1 / 60)
    const now = made()
    return [now - before, ...await onward(left - 1, now)]
  }
  return onward(frames, made())
}

describe('the lines the widget runs', () => {
  test('runs a line in the sheet over the plate, its path measured in shares of itself', async () => {
    const { widget } = await running()
    const lines      = widget.findAll('path.tr-cycle-trace')
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.every(line => line.attributes('pathLength') === '1')).toBe(true)
  })

  test.each([
    { frames: 120, span: 'two seconds of the first pass' },
    { frames: 840, span: 'a whole lap' }
  ])('makes no element on most frames over $span', async ({ frames }) => {
    const { run } = await running()
    const each    = await added(run, frames)
    expect(each.filter(nodes => nodes === 0).length / frames).toBeGreaterThan(0.8)
    expect(Math.max(...each)).toBeGreaterThan(0)
    expect(Math.max(...each)).toBeLessThan(40)
  })

  test('runs no line for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const lay        = resizing()
    const { widget } = cycled()
    await lay(960)
    expect(widget.findAll('path.tr-cycle-trace')).toHaveLength(0)
  })
})
