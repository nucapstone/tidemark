// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { CLOSING } from '../../../../../../docs/classroom/presentations/2.0/slides/closing.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/** The closing slide's chart, the group its depth lines are drawn in. */
function charted(): Element {
  staging()
  return staged(CLOSING, framed()).svg.querySelector('[data-mark=depth]')!.parentElement!
}

describe('the closing chart', () => {
  test('draws six depth lines as paths with nothing to composite on a frame of the swell', () => {
    const chart = charted()
    const costly = '[mask],[filter],[clip-path]'
    expect([
      chart.querySelectorAll('path[data-mark=depth][d^="M"]').length,
      chart.matches(costly),
      chart.querySelectorAll(costly).length
    ]).toEqual([6, false, 0])
  })

  test('holds the line the move from slide 12 ends on, barely faded, at its first frame', () => {
    staging()
    const scene = staged(CLOSING, framed())
    scene.go(0, false, 0)
    expect(scene.svg.querySelector('[data-mark=trace]')!.getAttribute('opacity')).toBe('0.99')
  })

  test('traces a shore thinned far enough to redraw and little enough to keep the islets', () => {
    const svg = charted().closest('svg')!
    const shore = svg.querySelector('defs path')!.getAttribute('d')!
    expect([shore.match(/M/gu)!.length > 200, shore.match(/[ML]/gu)!.length < 5000]).toEqual([true, true])
  })
})
