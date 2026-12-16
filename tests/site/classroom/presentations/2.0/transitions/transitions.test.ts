// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING }                    from '../../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stage }                        from '../../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { holding }                      from '../../../../common/harness/mounting.ts'
import { broken, framed, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The player a half second into an incoming transition, or the settled
 * drawing at the same time once the reader holds motion.
 */
function player() {
  staging()
  const host = framed()
  const view = stage(host)
  onTestFinished(() => { view.dispose() })
  return {
    host,

    enter(slide: number) {
      view.place({ beat: 0, slide }, RECORDING.slides[slide]![0]! + 0.5, false, true)
    }
  }
}

describe('the recorded transitions', () => {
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
