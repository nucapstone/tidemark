// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { SLIDES }                                        from '../../../../../classroom/presentations/1.0/slides/slides.ts'
import type { Scene }                                    from '../../../../../classroom/presentations/beats/scene.ts'
import { after }                                         from '../../../common/harness/mounting.ts'
import { PLAYED_THROUGH, broken, staged, staging, test } from '../../../common/presentations/stage.ts'

/**
 * The beats of each slide on which its drawing moves on its own once the
 * beat's motion has ended, by the slide's name: slide 3's tide and swell,
 * slide 2's survey rings on their beat, and the water under slide 9's
 * horizon.
 */
const MOVING: Readonly<Record<string, readonly number[]>> = {
  'Closing'                   : [0, 1],
  'One Number, Read Two Ways' : [0, 1, 2, 3, 4, 5, 6],
  'Who Reads Maine’s Tide'    : [3]
}
/**
 * The most frames a slide takes to come to rest once an instant step to a
 * beat lands, two frames in a row writing nothing to its drawing, past which a
 * beat still writing moves on its own.
 */
const RESTING = 6
/**
 * Each slide of the talk beside whether its drawing moves on its own on each
 * of its beats.
 */
const CASES = SLIDES.map(({ slide }) => ({
  moving : slide.beats.map((_, beat) => (MOVING[slide.name] ?? []).includes(beat)),
  name   : slide.name,
  slide  : slide
}))

/**
 * Whether `scene` comes to rest within `RESTING` frames of an instant step to
 * `beat`, two frames in a row writing nothing to its drawing, each frame's
 * writes taken as the frame ends.
 */
function rests(scene: Scene, beat: number): boolean {
  const watching = new MutationObserver(() => {})
  scene.go(beat, true)
  watching.observe(scene.svg, { attributes: true, characterData: true, childList: true, subtree: true })
  let quiet = 0
  for (let frame = 0; frame < RESTING && quiet < 2; frame++) {
    vi.advanceTimersToNextFrame()
    quiet = watching.takeRecords().length > 0 ? 0 : quiet + 1
  }
  watching.disconnect()
  return quiet === 2
}

/**
 * What `scene` shows after it steps to each of its beats in turn and `waits`,
 * as `read` reads it.
 */
const stepped = <Read>(
  scene : Scene,
  read  : () => Read,
  waits : (beat: number) => Promise<void>
): Promise<Read[]> =>
  scene.slide.beats.reduce(async (done, _, beat) => {
    const seen = await done
    await waits(beat)
    return [...seen, read()]
  }, Promise.resolve([] as Read[]))

describe('each slide of the talk', () => {
  test.for(CASES)('draws every beat of $name with every number a number', PLAYED_THROUGH, async ({ slide }) => {
    staging()
    const scene = staged(slide)
    const odd   = await stepped(scene, () => broken(scene.svg), async beat => {
      scene.go(beat)
      await after(1500)
    })
    expect(odd.flat()).toStrictEqual([])
  })

  test.for(CASES)('stands still on each beat of $name once its motion ends, unless it moves on its own', PLAYED_THROUGH, async ({
    moving,
    slide
  }) => {
    staging()
    const scene = staged(slide)
    await document.fonts.ready
    expect(slide.beats.map((_, beat) => !rests(scene, beat))).toStrictEqual(moving)
  })
})
