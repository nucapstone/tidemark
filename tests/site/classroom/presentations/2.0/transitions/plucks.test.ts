// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The four federal anchors' marks on the change out of slide 1, read at any
 * millisecond of its run beside every mark drawn under them.
 */
function marks(): (ms: number) => { anchors: SVGElement[]; labs: SVGElement[] } {
  staging()
  const frame = framed()
  const [outgoing, incoming] = [0, 1].map(index => {
    const scene = staged(SLIDES[index]!.slide, frame)
    scene.go(index ? 0 : scene.last, true)
    return scene.svg.parentElement!
  })
  const take = GAPS[0]!
  const veil = veilIn(frame)
  const draw = take.draw(veil)
  return ms => {
    draw(ms / take.duration, incoming!, outgoing!)
    const drawn = [...frame.querySelectorAll<SVGElement>('circle[stroke-width="2.4"]')]
    return { anchors: drawn.slice(-4), labs: drawn.slice(0, -4) }
  }
}

const places = (parts: readonly Element[]): string[] =>
  parts.map(part => `${part.getAttribute('cx')} ${part.getAttribute('cy')}`)

describe('the change from slide 1 into slide 2', () => {
  test.for([
    ['the first lab ring', 'labs', 0, 410],
    ['the last lab ring', 'labs', -1, 1450],
    ['the first anchor, into its answering note', 'anchors', 0, 1640],
    ['the last anchor', 'anchors', -1, 1760]
  ] as const)('lands %s on its millisecond', ([, kind, index, end]) => {
    const at = marks()
    const place = (ms: number): string | undefined => places(at(ms)[kind]).at(index)
    const early = place(end - 60)
    const landed = place(end)
    expect(place(2600)).toBe(landed)
    expect(early).not.toBe(landed)
  })

  test('draws the anchors over the lab rings, fading them alone', () => {
    const { anchors, labs } = marks()(2600)
    expect(anchors.map(mark => mark.style.opacity)).toStrictEqual(['0', '0', '0', '0'])
    expect(new Set(labs.map(mark => mark.style.opacity))).toStrictEqual(new Set(['1']))
  })
})
