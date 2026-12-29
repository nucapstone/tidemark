// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { OPENING_CUE } from '../../../../../../docs/classroom/presentations/1.0/cues/opening.ts'
import { OPENING } from '../../../../../../docs/classroom/presentations/1.0/slides/opening.ts'
import { SOUNDS } from '../../../../../../docs/classroom/presentations/1.0/talk/sounds.ts'
import { Corner } from '../../../../../../docs/classroom/presentations/corner/corner.ts'
import { after, test } from '../../../../common/harness/mounting.ts'
import { hearing, tonesOf } from '../../../../common/presentations/audio.ts'
import { framed, staged, staging } from '../../../../common/presentations/stage.ts'

/**
 * How each part the cue brings in stands: hidden by its opacity, or by its
 * clip for the horizon, or shown, by its class.
 */
const standing = (svg: SVGSVGElement): Record<string, string[]> => ({
  horizon: [...svg.querySelectorAll<SVGElement>('.tk-horizon')].map(part => part.style.clipPath),
  title: [...svg.querySelectorAll<SVGElement>('.tk-wordmark, .tk-tagline')].map(part => part.style.opacity)
})

describe('the opening cue', () => {
  test('holds the first slide’s parts back and brings each in on its note, with its sound', async () => {
    staging()
    const frame = framed()
    const corner = new Corner(frame)
    onTestFinished(() => {
      corner.dispose()
    })
    const audio = hearing({ sounds: SOUNDS })
    const scene = staged(OPENING, frame)
    OPENING_CUE.play(scene.svg, corner)
    const held = standing(scene.svg)
    await after(5000)
    const shown = standing(scene.svg)
    expect([held, shown, audio.tones()]).toStrictEqual([
      { horizon: ['inset(0 100% 0 0)'], title: ['0', '0'] },
      { horizon: ['inset(0 0 0 0)'], title: ['', ''] },
      tonesOf(SOUNDS.cues[OPENING_CUE.voice]!)
    ])
  })

  test('clears the notes still to come once stopped, every part shown at once', async () => {
    staging()
    const frame = framed()
    const corner = new Corner(frame)
    onTestFinished(() => {
      corner.dispose()
    })
    const scene = staged(OPENING, frame)
    const stop = OPENING_CUE.play(scene.svg, corner)
    await after(1000)
    stop()
    await after(5000)
    expect(standing(scene.svg)).toStrictEqual({ horizon: [''], title: ['', ''] })
  })
})
