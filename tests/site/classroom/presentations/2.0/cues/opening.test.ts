// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { OPENING_CUE } from '../../../../../../docs/classroom/presentations/2.0/cues/opening.ts'
import { OPENING } from '../../../../../../docs/classroom/presentations/2.0/slides/opening.ts'
import { SOUNDS } from '../../../../../../docs/classroom/presentations/2.0/talk/sounds.ts'
import { Corner } from '../../../../../../docs/classroom/presentations/corner/corner.ts'
import { after, holding } from '../../../../common/harness/mounting.ts'
import { hearing, tonesOf } from '../../../../common/presentations/audio.ts'
import { broken, framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

describe('the 2.0 opening cue', () => {
  test('rises over the tide staff and settles onto the banner, with its sound', async () => {
    staging()
    const frame = framed()
    const corner = new Corner(frame, true)
    onTestFinished(() => {
      corner.dispose()
    })
    const audio = hearing({ sounds: SOUNDS })
    const scene = staged(OPENING, frame)
    scene.go(0, true)
    const stop = OPENING_CUE.play(scene.svg, corner)
    const odd = await [700, 700, 1200, 800, 900, 500].reduce(async (done: Promise<string[]>, step) => {
      const seen = await done
      await after(step)
      return [...seen, ...broken(scene.svg)]
    }, Promise.resolve([]))
    const display = (scene.svg.lastElementChild as SVGGElement).style.display
    stop()
    expect([odd, display, audio.tones()]).toStrictEqual([[], 'none', tonesOf(SOUNDS.cues[OPENING_CUE.voice]!)])
  })

  test('lands at once while the site’s drawings hold and cleans up on stop', async () => {
    staging()
    const frame = framed()
    const corner = new Corner(frame, true)
    onTestFinished(() => {
      corner.dispose()
    })
    await holding()
    const scene = staged(OPENING, frame)
    const before = scene.svg.childElementCount
    const stop = OPENING_CUE.play(scene.svg, corner)
    await after(50)
    expect(scene.svg.childElementCount).toBe(before + 1)
    stop()
    expect(scene.svg.childElementCount).toBe(before)
  })

  test('falls back to default banner bounds on a bare SVG without a band', () => {
    staging()
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    document.body.append(svg)
    const drawn = OPENING_CUE.draw(svg)
    drawn.frame(1500)
    expect(broken(svg)).toStrictEqual([])
    drawn.dispose()
  })
})
