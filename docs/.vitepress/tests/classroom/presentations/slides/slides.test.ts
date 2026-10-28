// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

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
 * Each slide of the talk beside whether its drawing moves on its own on each
 * of its beats.
 */
const CASES = SLIDES.map(({ slide }) => ({
  moving : slide.beats.map((_, beat) => (MOVING[slide.name] ?? []).includes(beat)),
  name   : slide.name,
  slide  : slide
}))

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

  test.for(CASES)('stands still on each beat of $name once its motion ends, unless it moves on its own', async ({
    moving,
    slide
  }) => {
    staging()
    const scene    = staged(slide)
    let seen       = 0
    const watching = new MutationObserver(records => { seen += records.length })
    const changed  = await stepped(scene, () => seen > 0, async beat => {
      scene.go(beat, true)
      await after(100)
      seen = 0
      watching.observe(scene.svg, { attributes: true, characterData: true, childList: true, subtree: true })
      await after(500)
      seen += watching.takeRecords().length
      watching.disconnect()
    })
    expect(changed).toStrictEqual(moving)
  })
})
