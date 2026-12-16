// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { SLIDES }                                from '../../../../../../docs/classroom/presentations/1.0/slides/slides.ts'
import { SOUNDS }                                from '../../../../../../docs/classroom/presentations/1.0/talk/sounds.ts'
import { GAPS }                                  from '../../../../../../docs/classroom/presentations/1.0/transitions/transitions.ts'
import { run }                                   from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { FRAME, after, holding }                 from '../../../../common/harness/mounting.ts'
import { hearing, tonesOf }                      from '../../../../common/presentations/audio.ts'
import { broken, framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * A layer on `frame` holding slide `index` drawn at its first or last beat,
 * as the step-through stacks the two a transition runs between, taken down
 * once the test ends.
 */
function layered(frame: HTMLElement, beat: 'first' | 'last', index: number): HTMLElement {
  const scene = staged(SLIDES[index]!.slide, frame)
  scene.go(beat === 'first' ? 0 : scene.last, true)
  return scene.svg.parentElement!
}

/**
 * A stage laid out on the page for a transition from slide `gap` into the
 * next: its frame and both layers.
 */
function stacked(gap: number): { frame: HTMLElement, incoming: HTMLElement, outgoing: HTMLElement } {
  staging()
  const frame    = framed()
  const outgoing = layered(frame, 'last', gap - 1)
  return { frame, incoming: layered(frame, 'first', gap), outgoing }
}

describe('each transition', () => {
  test.for(GAPS.map((take, gap) => ({ gap: gap + 1, name: take.name, take })))(
    'carries slide $gap into the next as $name, with its sound, until the next stands alone',
    async ({ gap, take }) => {
      const audio                         = hearing({ sounds: SOUNDS })
      const { frame, incoming, outgoing } = stacked(gap)
      const running                       = run(frame, outgoing, incoming, take)
      const odd                           = await [1, 2, 3].reduce(async (done: Promise<string[]>) => {
        const seen = await done
        await after(take.duration / 4)
        return [...seen, ...[...frame.querySelectorAll('svg')].flatMap(broken)]
      }, Promise.resolve([]))
      const veiled = frame.querySelector('.tk-veil') !== null
      await after(take.duration / 4 + FRAME)
      await running
      const left = [frame.querySelector('.tk-veil'), incoming.style.clipPath, outgoing.style.opacity]
      expect([odd, veiled, left, audio.tones()]).toStrictEqual([
        [], true, [null, '', ''], tonesOf(SOUNDS.transitions[take.cue]!)
      ])
    }
  )

  test('drops the veil and leaves the cue silent when interrupted before the first frame', async () => {
    const audio                         = hearing({ sounds: SOUNDS })
    const { frame, incoming, outgoing } = stacked(1)
    const stop                          = new AbortController()
    const running                       = run(frame, outgoing, incoming, GAPS[0], stop.signal)
    stop.abort()
    expect(frame.querySelector('.tk-veil')).toBeNull()
    await after(GAPS[0].duration + FRAME)
    await running
    expect(audio.tones()).toBe(0)
    await run(frame, outgoing, incoming, GAPS[0], stop.signal)
    expect(frame.querySelector('.tk-veil')).toBeNull()
  })

  test('lands at once while the site’s drawings hold', async () => {
    await holding()
    const { frame, incoming, outgoing } = stacked(1)
    const running                       = run(frame, outgoing, incoming, GAPS[0])
    await after(20)
    await running
    expect(frame.querySelector('.tk-veil')).toBeNull()
  })
})
