// @vitest-environment happy-dom
import { expect } from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { interrupted, moving } from '../../../../common/presentations/gaps.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * Slide 10 and the change into it, drawn as the live deck draws them, the
 * slide’s own frame and then the change’s, with how far east the slide’s swell
 * stands.
 */
function joining() {
  staging()
  const frame = framed()
  const outgoing = staged(SLIDES[8]!.slide, frame, 9)
  outgoing.go(outgoing.last, true)
  const scene = staged(SLIDES[9]!.slide, frame, 10)
  scene.go(0, true)
  const draw = GAPS[8]!.draw(veilIn(frame))
  const swell = scene.svg.querySelector('.tk-cb-pen')!.parentElement!
  return {
    scene,

    drawBoth(now: number, share: number): void {
      scene.frame(now)
      draw(share, scene.svg.parentElement!, outgoing.svg.parentElement!)
    },
    east: (): number => Number(/translate\((-?[\d.]+)/u.exec(swell.getAttribute('transform')!)![1])
  }
}

// Two ends 2 s apart stand 36 units apart on an 80-unit swell, so one page-clock phase cannot pass both.
test.for([12_000, 14_000])('keeps slide 10’s swell where the change leaves it, ending %i ms on', ahead => {
  const { drawBoth, east, scene } = joining()
  const end = performance.now() + ahead
  drawBoth(end - 32, 0.99)
  drawBoth(end - 16, 0.999)
  const left = east()
  drawBoth(end, 1)

  // The jump, wrapped to half a wavelength either way.
  expect(Math.abs(((((east() - left + 40) % 80) + 80) % 80) - 40)).toBeLessThan(0.5)
  scene.frame(end + 1000)
  expect(east()).toBeCloseTo(left - 18, 0)
})

test('flies the count of misses a fraction of a frame ahead of the change’s clock', () => {
  const { paint, veil } = moving(9)
  paint(1200 / 2400)
  const count = veil.querySelector<SVGElement>('text[dominant-baseline="central"]')!

  // 59.0% on the change’s own clock, 64.7% at 20/3 ms ahead of it.
  expect(count.style.fill).toContain('var(--tm-ink) 64.7%')
})

test('builds the staff off the page, so no join of slide 9’s veil falls between its style reads', () => {
  expect(interrupted(9)).toStrictEqual([0, true])
})

test('runs the veil’s swell and slide 10’s together while the change goes on', () => {
  const { incoming, paint, veil } = moving(9)
  paint(2000 / 2400)
  const swell = incoming.querySelector('.tk-cb-pen')!.parentElement!
  const line = veil.querySelector('g[mask] > path:last-child')!.getAttribute('d')!
  // What is left of each height once a swell 7.0 units east of its start is taken off.
  const rest = Array.from(line.matchAll(/[ML]([\d.]+) ([\d.]+)/gu), ([, x, y]) => {
    return Number(y) - 4 * Math.sin(((Number(x) - 7.02) * Math.PI) / 40)
  })
  expect(swell.getAttribute('transform')).toBe('translate(7.0 0)')
  expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(0.5)
})

test('gives both slides a layer of their own for the change into slide 11 alone', () => {
  const { incoming, outgoing, paint } = moving(10)
  const hints = (): string[] => [incoming.style.willChange, outgoing.style.willChange]
  paint(0.5)
  expect(hints()).toStrictEqual(['transform, opacity', 'transform, opacity'])
  paint(1)
  expect(hints()).toStrictEqual(['', ''])
})
