// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import * as lines        from '../../../../../../docs/classroom/presentations/1.0/slides/lines.ts'
import { BLANK, staged } from '../../../../common/presentations/stage.ts'

describe('slide 3’s lines and words', () => {
  it('draws a bracket on its four points, and leaves one short of four alone', () => {
    const points = Array.from({ length: 4 }, () => new DOMPoint())
    lines.brace(points, 100, 10, 50)
    lines.brace(points.slice(1), 0, 0, 0)
    expect(points.map(({ x, y }) => [x, y])).toStrictEqual([[92, 10], [100, 10], [100, 50], [92, 50]])
  })

  it('sets a formula’s operators upright, its subscripts dropped, and a part with no class bare', () => {
    const scene = staged(BLANK)
    const text  = lines.formula(
      scene, 0, 100, [['h', 'tm-length-h'], ['S', '', true], [' − ', '']], 50, 'tk-math', scene.svg
    )
    const spans = [...text.children].map(span => [span.getAttribute('class'), span.getAttribute('y')])
    expect(spans).toStrictEqual([['tm-length-h', '100'], [null, '115'], ['tk-op', '100']])
  })
})
