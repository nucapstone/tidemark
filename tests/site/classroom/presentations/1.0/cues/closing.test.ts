// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'

import { CLOSING_CUE }                   from '../../../../../../docs/classroom/presentations/1.0/cues/closing.ts'
import { CUE }                           from '../../../../../../docs/classroom/presentations/1.0/cues/tide.ts'
import { CLOSING }                       from '../../../../../../docs/classroom/presentations/1.0/slides/closing.ts'
import { SOUNDS }                        from '../../../../../../docs/classroom/presentations/1.0/talk/sounds.ts'
import type { Scene }                    from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { Corner }                        from '../../../../../../docs/classroom/presentations/corner/corner.ts'
import { after, holding }                from '../../../../common/harness/mounting.ts'
import { hearing, tonesOf }              from '../../../../common/presentations/audio.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The browser's own animations as a stand-in keeps them, as a CSS animation
 * where `css` says so: running `frames` on `target`, 400 ms in.
 */
const animation = (css: boolean, frames: Keyframe[], target: Element): Animation => Object.setPrototypeOf({
  cancel       : vi.fn<() => void>(),
  commitStyles : vi.fn<() => void>(),
  currentTime  : 400,

  effect: {
    getKeyframes : () => frames.map(frame => ({ ...frame, computedOffset: 0 })),
    getTiming    : () => ({ delay: 0, duration: 1000 }),
    target       : target
  }
}, css ? CSSAnimation.prototype : Object.prototype) as Animation

/**
 * The last slide at its last beat on a frame of its own, with James in the
 * corner beside it, on a page declaring what every slide draws from, both
 * taken down once the test ends.
 */
async function closing(): Promise<{ corner: Corner, frame: HTMLElement, scene: Scene }> {
  staging()
  const frame  = framed()
  const corner = new Corner(frame)
  onTestFinished(() => { corner.dispose() })
  corner.set('james')
  const scene  = staged(CLOSING, frame)
  scene.go(scene.last, true)
  await after(100)
  return { corner, frame, scene }
}

/**
 * Every letter and mark the cue has split from the slide, by how much of it
 * still shows.
 */
const showing = (svg: SVGSVGElement): string[] =>
  [...svg.querySelectorAll<SVGGElement>('[filter] > [filter] > g > g')].map(wrap =>
    wrap.querySelector('text')?.style.fillOpacity ?? wrap.style.opacity)

/**
 * The closing cue played over the last slide, beside the page it plays on,
 * what the slide draws on, and what stops the cue.
 */
async function played(): Promise<{ corner: Corner, frame: HTMLElement, scene: Scene, stop: () => void }> {
  const { corner, frame, scene } = await closing()
  return { corner, frame, scene, stop: CLOSING_CUE.play(scene.svg, corner) }
}

/**
 * How many veils `frame` holds beside whether the slide's drawing holds the
 * speaker's corner.
 */
const flooded = (corner: Corner, frame: HTMLElement, scene: Scene): [number, boolean] =>
  [frame.querySelectorAll('.tk-veil').length, scene.svg.contains(corner.svg)]

describe('the closing cue, played', () => {
  test('sounds its voice as it starts', async () => {
    const audio    = hearing({ sounds: SOUNDS })
    const { stop } = await played()
    stop()
    expect(audio.tones()).toBe(tonesOf(SOUNDS.cues[CLOSING_CUE.voice]!))
  })

  test('floods the last slide, the corner going under', async () => {
    const { corner, frame, scene, stop } = await played()
    await after(1500)
    const flooding                       = flooded(corner, frame, scene)
    stop()
    expect(flooding).toStrictEqual([1, true])
  })

  test('drains the flood and lifts the corner out of the slide once stopped', async () => {
    const { corner, frame, scene, stop } = await played()
    await after(1500)
    stop()
    expect(flooded(corner, frame, scene)).toStrictEqual([0, false])
  })

  test('melts every word away by its end', async () => {
    const { scene, stop } = await played()
    await after(1500 + 1000 * CUE.length)
    const melted          = showing(scene.svg)
    stop()
    expect([melted.length > 20, new Set(melted)]).toStrictEqual([true, new Set(['0'])])
  })

  test('drains at once to its last frame while the site’s drawings hold', async () => {
    const { corner, scene } = await closing()
    await holding()
    const stop              = CLOSING_CUE.play(scene.svg, corner)
    await after(50)
    const melted            = new Set(showing(scene.svg))
    stop()
    expect(melted).toStrictEqual(new Set(['0']))
  })
})

describe('the closing cue, on the slide’s own animations', () => {
  test('holds a drift that moves a part where it stands and carries every other animation on', async () => {
    vi.stubGlobal('CSSAnimation', vi.fn<() => void>())
    const { corner, scene }      = await closing()
    const part                   = scene.svg.querySelector<SVGGElement>('.tk-drift')!
    const [drift, breath, other] = [
      animation(true, [{ transform: 'none' }], part), animation(true, [{ opacity: 1 }], part),
      animation(false, [{ opacity: 0 }], part)
    ]
    vi.spyOn(scene.svg, 'getAnimations').mockReturnValue([drift, breath, other])
    const carried = vi.spyOn(part, 'animate').mockReturnValue(animation(false, [], part))
    const stop    = CLOSING_CUE.play(scene.svg, corner)
    stop()
    const committed = vi.mocked(drift.commitStyles).mock.calls.length
    const timing    = { delay: -400, duration: 1000 }
    expect([committed, carried.mock.calls, part.style.animation]).toStrictEqual([
      1, [[[{ opacity: 1 }], timing], [[{ opacity: 0 }], timing]], 'none'
    ])
  })
})
