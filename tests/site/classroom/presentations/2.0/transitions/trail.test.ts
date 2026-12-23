// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { trail } from '../../../../../../docs/classroom/presentations/2.0/transitions/trail.ts'
import { veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

const SVG = 'http://www.w3.org/2000/svg'

/**
 * Slide 7's layer `ms` into the take from slide 6: the ground under it and the
 * transform on its map.
 */
function followed(ms: number): { ground: string; map: string } {
  staging()
  const frame = framed()
  const before = staged(SLIDES[5]!.slide, frame)
  before.go(before.last, true)
  // The page stamps each layer's date in its corner, which a slide alone lacks
  const stamp = document.createElementNS(SVG, 'text')
  stamp.setAttribute('class', 'tk-end tk-halo')
  before.svg.append(stamp)
  const after = staged(SLIDES[6]!.slide, frame)
  after.go(0, true)
  const [next, last] = [after.svg.parentElement!, before.svg.parentElement!]
  const veil = veilIn(frame)
  const [defs, layer] = [document.createElementNS(SVG, 'defs'), document.createElementNS(SVG, 'g')]
  veil.append(defs, layer)
  trail({ defs, from: before.svg, incoming: next, layer, outgoing: last, to: after.svg, veil })(ms, next, last)
  return { ground: next.style.background, map: next.querySelector('[data-map]')!.getAttribute('transform') ?? '' }
}

/**
 * How large the camera draws slide 7's map `ms` into the take, as a share of its
 * own size.
 */
const size = (ms: number): number => Number(/scale\(([\d.]+)\)/u.exec(followed(ms).map)![1])

describe('the camera that follows the coast into slide 7', () => {
  test('lays slide 7 over slide 6 with its ground clear', () => {
    expect(followed(1300).ground).toBe('transparent')
  })

  test.for([
    [44, 0.1429],
    [1012, 0.2714],
    [1980, 1]
  ] as const)('at %i ms draws the map at %f of its size', ([ms, share]) => {
    expect(size(ms)).toBeCloseTo(share, 3)
  })

  test('hands slide 7 back its own ground and map once the take ends', () => {
    expect(followed(2200)).toEqual({ ground: '', map: '' })
  })
})
