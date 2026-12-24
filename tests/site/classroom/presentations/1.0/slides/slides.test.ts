// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/1.0/slides/slides.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { heading } from '../../../../../../docs/classroom/presentations/stage/type.ts'
import { FRAME, after } from '../../../../common/harness/mounting.ts'
import { broken, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The beats of each slide on which its drawing moves on its own once the
 * beat's motion has ended, by the slide's name: slide 3's tide and swell,
 * slide 2's survey rings on their beat, and the water under slide 9's
 * horizon.
 */
const MOVING: Readonly<Record<string, readonly number[]>> = {
  Closing: [0, 1],
  'One Number, Read Two Ways': [0, 1, 2, 3, 4, 5, 6],
  'Who Reads Maine’s Tide': [3]
}
/**
 * The most frames a slide takes to come to rest once an instant step to a
 * beat lands, two frames in a row writing nothing to its drawing, past which a
 * beat still writing moves on its own.
 */
const RESTING = 6
/**
 * Each beat of each slide of the talk beside whether the slide's drawing
 * stands still once the beat's motion ends.
 */
const BEATS = SLIDES.flatMap(({ slide }) =>
  slide.beats.map((_, beat) => ({
    beat: beat,
    name: slide.name,
    slide: slide,
    still: !(MOVING[slide.name] ?? []).includes(beat)
  }))
)
/**
 * The first beat of each slide, which the slide steps to from no beat at all.
 */
const FIRSTS = BEATS.filter(({ beat }) => beat === 0)
/**
 * Every beat of each slide past its first, which the slide steps to from the
 * beat before.
 */
const LATER = BEATS.filter(({ beat }) => beat > 0)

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

describe('each slide of the talk', () => {
  test.for(FIRSTS)('draws the first beat of $name with every number a number', async ({ slide }) => {
    staging()
    const scene = staged(slide)
    scene.go(0)
    await after(1500)
    expect(broken(scene.svg)).toStrictEqual([])
  })

  test.for(LATER)(
    'draws beat $beat of $name, stepped to from the beat before, with every number a number',
    async ({ beat, slide }) => {
      staging()
      const scene = staged(slide)
      scene.go(beat - 1, true)
      await after(2 * FRAME)
      scene.go(beat)
      await after(1500)
      expect(broken(scene.svg)).toStrictEqual([])
    }
  )

  test.for(BEATS)(
    'stands still on beat $beat of $name once its motion ends: $still',
    async ({ beat, slide, still }) => {
      staging()
      const scene = staged(slide)
      await document.fonts.ready
      expect(rests(scene, beat)).toBe(still)
    }
  )
})

describe('the head of each slide of the 1.0 talk', () => {
  test.for(SLIDES.map(({ slide }) => ({ name: slide.name, slide })))(
    'keeps the kicker and the folio of $name on 96 and its title on 160',
    ({ slide }) => {
      staging()
      const host = document.createElement('div')
      document.body.append(host)
      const scene = new Scene(
        host,
        {
          ...slide,
          draw: sc => {
            heading(sc, 'KICKER', 'Title')
          }
        },
        { folio: 1 }
      )
      onTestFinished(() => {
        scene.dispose()
      })
      expect(
        [...scene.svg.querySelectorAll('text')].map(text => [text.textContent, text.getAttribute('y')])
      ).toStrictEqual([
        ['KICKER', '96'],
        ['Title', '160'],
        ['01', '96']
      ])
    }
  )
})
