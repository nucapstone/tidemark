// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { CLOSING_CUE }                         from '../../../../../../docs/classroom/presentations/2.0/cues/closing.ts'
import { CLOSING }                             from '../../../../../../docs/classroom/presentations/2.0/slides/closing.ts'
import { SOUNDS }                              from '../../../../../../docs/classroom/presentations/2.0/talk/sounds.ts'
import { Corner }                              from '../../../../../../docs/classroom/presentations/corner/corner.ts'
import { after, holding }                      from '../../../../common/harness/mounting.ts'
import { hearing, tonesOf }                    from '../../../../common/presentations/audio.ts'
import { broken, framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The closing slide at its final beat on a frame with James in the corner.
 */
async function closing() {
  staging()
  const frame  = framed()
  const corner = new Corner(frame, true)
  onTestFinished(() => { corner.dispose() })
  corner.set('james')
  const scene  = staged(CLOSING, frame)
  scene.go(scene.last, true)
  await after(100)
  return { corner, frame, scene }
}

describe('the 2.0 closing cue', () => {
  test('splashes, carries the marks away, fades the corner, and sounds its voice', async () => {
    const audio               = hearing({ sounds: SOUNDS })
    const { corner, scene }   = await closing()
    const stop                = CLOSING_CUE.play(scene.svg, corner)
    const odd                 = await [300, 600, 1100, 1200, 1300].reduce(async (done: Promise<string[]>, step) => {
      const seen = await done
      await after(step)
      return [...seen, ...broken(scene.svg)]
    }, Promise.resolve([]))
    const faded               = corner.svg.style.opacity
    const hasCue              = scene.svg.querySelector('[data-cue="closing"]') !== null
    stop()
    expect([odd, hasCue, faded, corner.svg.style.opacity, scene.svg.querySelector('[data-cue="closing"]'), audio.tones()])
      .toStrictEqual([[], true, '0', '', null, tonesOf(SOUNDS.cues[CLOSING_CUE.voice]!)])
  })

  test('lands at its end frame while the site’s drawings hold', async () => {
    const { corner, scene } = await closing()
    await holding()
    const stop              = CLOSING_CUE.play(scene.svg, corner)
    await after(50)
    const faded             = corner.svg.style.opacity
    stop()
    expect([faded, corner.svg.style.opacity]).toStrictEqual(['0', ''])
  })
})
