// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { LENS, onLens } from '../../../../../../docs/classroom/presentations/2.0/slides/residual-lens.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { trail } from '../../../../../../docs/classroom/presentations/2.0/transitions/trail.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { ACTIVE } from '../../../../../../docs/classroom/presentations/stage/gauges.ts'
import { veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The one frame the picture runs behind the take, in milliseconds.
 */
const FRAME = 1000 / 60
const SVG = 'http://www.w3.org/2000/svg'

/**
 * The take from slide 6 `ms` in: slide 7's layer and the circles the take rings
 * its gauges with. Each gauge's dot stands where slide 7 draws the gauge, drawn
 * an eighth that size about one point, which happy-dom, laying out no transform,
 * cannot read from the slide.
 */
function taken(ms: number): { next: HTMLElement; rings: SVGCircleElement[] } {
  const { after, before, frame, last, next } = slides()
  const veil = veilIn(frame)
  const [defs, layer] = [document.createElementNS(SVG, 'defs'), document.createElementNS(SVG, 'g')]
  veil.append(defs, layer)
  trail({ defs, from: before.svg, incoming: next, layer, outgoing: last, to: after.svg, veil })(ms, next, last)
  return { next, rings: [...layer.querySelectorAll<SVGCircleElement>(':scope > circle')] }
}

/**
 * Slides 6 and 7 staged in one frame, each gauge's dot on slide 6 moved as
 * `taken` describes.
 */
function slides() {
  staging()
  const frame = framed()
  const before = staged(SLIDES[5]!.slide, frame)
  before.go(before.last, true)
  const dots = before.svg.querySelectorAll('.tk-dt-dot')
  ACTIVE.forEach((gauge, i) => {
    const [x, y] = onLens(gauge)
    dots[i]!.setAttribute('cx', String(1100 + (x - LENS.cx) / 8))
    dots[i]!.setAttribute('cy', String(400 + (y - LENS.cy) / 8))
  })
  // The page stamps each layer's date in its corner, which a slide alone lacks
  const stamp = document.createElementNS(SVG, 'text')
  stamp.setAttribute('class', 'tk-end tk-halo')
  before.svg.append(stamp)
  const after = staged(SLIDES[6]!.slide, frame)
  after.go(0, true)
  const [next, last] = [after.svg.parentElement!, before.svg.parentElement!]
  return { after, before, frame, last, next }
}

/**
 * Slide 7's layer `ms` into the take: the ground under it and the transform on
 * the whole layer.
 */
function followed(ms: number): { ground: string; moved: string } {
  const { next } = taken(ms)
  return { ground: next.style.background, moved: next.style.transform }
}

/**
 * How large the camera draws slide 7's layer `ms` into the take, as a share of
 * its own size.
 */
const size = (ms: number): number => Number(/scale\(([\d.]+)\)/u.exec(followed(ms).moved)![1])

describe('the camera that follows the coast into slide 7', () => {
  test('lays slide 7 over slide 6 with its ground clear', () => {
    expect(followed(1300).ground).toBe('transparent')
  })

  test('leaves the unseen layer at full size until its circle opens', () => {
    expect(followed(700).moved).toBe('')
  })

  test.for([
    [1012, 0.2397],
    [1980, 1]
  ] as const)('at %i ms draws the layer at %f of its size', ([ms, share]) => {
    expect(size(ms)).toBeCloseTo(share, 3)
  })

  test('hands slide 7 back its own ground and place once the take ends', () => {
    const { frame, last, next } = slides()
    const draw = GAPS[5]!.draw(veilIn(frame))
    draw(0.5, next, last)
    const during = next.style.background
    draw(1, next, last)
    const { background, transform, willChange } = next.style
    expect([during, background, transform, willChange]).toEqual(['transparent', '', '', ''])
  })
})

describe('slide 7’s opening', () => {
  test.for([
    [700, '0', false],
    [1300, '1', true],
    [1900, '1', false]
  ] as const)('a frame past %i ms shows the slide at %s, its circle open: %s', ([ms, opacity, circled]) => {
    const { next } = taken(ms + FRAME)
    expect(next.style.opacity).toBe(opacity)
    expect(next.style.maskImage.includes('radial-gradient')).toBe(circled)
  })
})

describe('the rings on the cue’s notes', () => {
  test.for([
    [96, -1],
    [136, 0],
    [406, 1],
    [646, 2],
    [882, 3],
    [1126, 4],
    [1626, 5]
  ] as const)('a frame past %i ms shows ring %i alone at its strongest', ([ms, sounding]) => {
    const strongest = taken(ms + FRAME).rings.map(ring => Number(ring.style.opacity) >= 0.9)
    expect(strongest).toEqual([0, 1, 2, 3, 4, 5].map(i => i === sounding))
  })
})

describe('the sheet and grain beside the two layers', () => {
  test.for([
    [0.5, 4],
    [1, 2]
  ] as const)('a take drawn to %f leaves %i elements in the frame besides the veil', ([share, count]) => {
    const { frame, last, next } = slides()
    const veil = veilIn(frame)
    const draw = GAPS[5]!.draw(veil)
    draw(0.5, next, last)
    draw(share, next, last)
    expect([...frame.children].filter(child => child !== veil)).toHaveLength(count)
  })
})
