// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { CLOSING } from '../../../../../../docs/classroom/presentations/2.0/slides/closing.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/** The closing slide's chart, the group its depth lines are drawn in. */
function charted(): Element {
  staging()
  return staged(CLOSING, framed()).svg.querySelector('.tk-cl-depth')!.parentElement!
}

describe('the closing chart', () => {
  test('draws six depth lines as paths with nothing to composite on a frame of the swell', () => {
    const chart = charted()
    const costly = '[mask],[filter],[clip-path]'
    expect([
      chart.querySelectorAll('path.tk-cl-depth[d^="M"]').length,
      chart.matches(costly),
      chart.querySelectorAll(costly).length
    ]).toEqual([6, false, 0])
  })

  test('rings the islets the shore’s broad thinning dropped', () => {
    const inner = charted().querySelector('.tk-cl-depth')!.getAttribute('d')!
    expect(inner.match(/M/gu)!.length).toBeGreaterThan(20)
  })
})
