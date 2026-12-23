// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stage } from '../../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { holding } from '../../../../common/harness/mounting.ts'
import { broken, framed, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The player part way into an incoming transition, a half second by default,
 * or the settled drawing at the same time once the reader holds motion.
 */
function player() {
  staging()
  const host = framed()
  const view = stage(host)
  onTestFinished(() => {
    view.dispose()
  })
  return {
    host,

    enter(slide: number, into = 0.5) {
      view.place({ beat: 0, slide }, RECORDING.slides[slide]![0]! + into, false, true)
    }
  }
}

describe('the recorded transitions', () => {
  test('show slide 2 faintly 900 ms after the recording reaches it, as the video does', () => {
    const { enter, host } = player()
    enter(1, 0.9)
    const incoming = host.querySelector(`svg[aria-label="${SLIDES[1]!.slide.name}"]`)!

    expect(Number(incoming.closest<HTMLElement>('.tk-layer')!.style.opacity)).toBeCloseTo(0.046, 2)
  })

  test('a stage with no width uses the fade until the next chapter', () => {
    const { enter, host } = player()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect())
    for (const slide of [1, 2, 4, 5, 6, 7, 8, 9]) {
      enter(slide)
      const veil = host.querySelector<SVGSVGElement>('svg.tk-veil')!
      expect(broken(veil)).toStrictEqual([])
      expect(veil.lastElementChild!.childElementCount).toBe(0)
    }
  })

  test('missing SVG boxes leave a clean fade for the coin and the chart', () => {
    const { enter, host } = player()
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect())
    for (const slide of [5, 9]) {
      enter(slide)
      const veil = host.querySelector<SVGSVGElement>('svg.tk-veil')!
      expect(broken(veil)).toStrictEqual([])
      expect(veil.lastElementChild!.childElementCount).toBe(0)
    }
  })

  test('holding motion removes both the veil and the departing slide on the same beat', async () => {
    const { enter, host } = player()
    enter(5)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(1)
    await holding()
    enter(5)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(0)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
    expect(host.querySelector<HTMLElement>('.tk-layer')!.style.clipPath).toBe('')
  })
})
