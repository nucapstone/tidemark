// @vitest-environment happy-dom
import { PAUSES }               from '@tidemark/kit/drawing'
import { flushPromises }        from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { posterAt, walled }      from '../../../common/credits/wall.ts'
import { after, focusing, test } from '../../../common/harness/mounting.ts'

/**
 * The run of one poster's motion, whose `finished` the test settles, and
 * which stands in the middle of its second pass when let go.
 */
function running(): { run: Animation, settle: () => void } {
  const { promise, resolve } = Promise.withResolvers<Animation>()
  const effect = {
    getComputedTiming : () => ({ currentIteration: 1.4 }),
    updateTiming      : vi.fn<(timing?: OptionalEffectTiming) => void>()
  }
  const run    = { effect, finished: promise } as unknown as Animation
  vi.spyOn(Element.prototype, 'getAnimations').mockReturnValue([run])
  return { run, settle: () => { resolve(run) } }
}

/**
 * The iterations each call set on the run, in order.
 */
const timed = (run: Animation): unknown[] =>
  vi.mocked(run.effect!.updateTiming).mock.calls.map(([timing]) => timing!.iterations)

describe('a mouse holding a kind', () => {
  test('plays a poster once a mouse rests on it, and lets the run end at rest once it leaves', async () => {
    const { run, settle } = running()
    const widget = walled()
    await posterAt(widget, 1).trigger('pointerenter', { pointerType: 'mouse' })
    expect(posterAt(widget, 1).attributes('data-playing')).toBeUndefined()
    await after(PAUSES.hold)
    expect(posterAt(widget, 1).attributes('data-playing')).toBe('')
    await posterAt(widget, 1).trigger('pointerleave')
    expect([posterAt(widget, 1).attributes('data-playing'), timed(run)]).toStrictEqual(['', [Infinity, 2]])
    settle()
    await flushPromises()
    expect(posterAt(widget, 1).attributes('data-playing')).toBeUndefined()
  })

  test('plays nothing for a mouse that crosses a poster quicker than the pause', async () => {
    running()
    const widget = walled()
    await posterAt(widget, 2).trigger('pointerenter', { pointerType: 'mouse' })
    await posterAt(widget, 2).trigger('pointerleave')
    await after(PAUSES.hold)
    expect(widget.findAll('[data-playing]')).toStrictEqual([])
  })

  test('holds a poster a mouse rests on through the mouse’s press and release', async () => {
    const { run } = running()
    const widget  = walled()
    await posterAt(widget, 2).trigger('pointerenter', { pointerType: 'mouse' })
    await after(PAUSES.hold)
    await posterAt(widget, 2).trigger('pointerup', { pointerType: 'mouse' })
    expect(timed(run)).toStrictEqual([Infinity])
  })
})

describe('the keyboard holding a kind', () => {
  test('plays the poster of the kind shown while the keyboard’s focus rests on a chip', async () => {
    running()
    const widget = walled()
    await focusing('[id] a')
    await widget.get('[id] a').trigger('focusin')
    expect(posterAt(widget, 0).attributes('data-playing')).toBe('')
  })

  test('plays nothing where the focus reaches a chip without the keyboard', async () => {
    running()
    vi.spyOn(Element.prototype, 'matches').mockReturnValue(false)
    const widget = walled()
    await widget.get('[id] a').trigger('focusin')
    expect(widget.findAll('[data-playing]')).toStrictEqual([])
  })
})

describe('a finger holding a kind', () => {
  test('plays a poster for as long as a finger presses on it', async () => {
    const { settle } = running()
    const widget = walled()
    await posterAt(widget, 0).trigger('pointerdown', { pointerType: 'touch' })
    expect(posterAt(widget, 0).attributes('data-playing')).toBe('')
    await posterAt(widget, 0).trigger('pointerup', { pointerType: 'touch' })
    settle()
    await flushPromises()
    expect(widget.findAll('[data-playing]')).toStrictEqual([])
  })

  test('moves the hold to the kind a finger presses next, the first finishing its run', async () => {
    running()
    const widget = walled()
    await posterAt(widget, 0).trigger('pointerdown', { pointerType: 'touch' })
    await posterAt(widget, 3).trigger('pointerdown', { pointerType: 'touch' })
    expect(widget.findAll('[data-playing]').map(poster => poster.element))
      .toStrictEqual([0, 3].map(at => posterAt(widget, at).element))
  })
})

describe('letting a kind go', () => {
  test.each([
    { gone: 'focusout', held: 'focusin', on: '[id] a' },
    { gone: 'pointercancel', held: 'pointerdown', on: 'button > span' }
  ])('lets the poster end its run at rest once a $gone ends the hold', async ({ gone, held, on }) => {
    const { settle } = running()
    const widget     = walled()
    await focusing('[id] a')
    await widget.get(on).trigger(held, { pointerType: 'touch' })
    const played = widget.findAll('[data-playing]').length
    await widget.get(on).trigger(gone)
    settle()
    await flushPromises()
    expect([played, widget.findAll('[data-playing]').length]).toStrictEqual([1, 0])
  })
})
