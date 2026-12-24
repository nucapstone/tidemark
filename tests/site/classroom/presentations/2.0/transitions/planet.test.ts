// @vitest-environment happy-dom
import { node } from '@tidemark/kit/drawing'
import { describe, expect } from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { G } from '../../../../../../docs/classroom/presentations/2.0/slides/cutaway.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

const INK = 'rgb(1, 2, 3)'
const STAMP = { height: 40, rx: 8, width: 92, x: 1240, y: 770 }
const TAKE = GAPS[2]!

/**
 * The move from slide 3 to slide 4 laid over both slides, drawn at any
 * millisecond before its end, its first frame already drawn, with the speaker's
 * stamp in the corner where `stamped`, and slide 4 holding its carried look,
 * its sea marked by a radius of 123, where `holds`.
 */
function carried(holds: boolean = false, stamped: boolean = false) {
  staging()
  const frame = framed()
  const from = staged(SLIDES[2]!.slide, frame)
  const to = staged(SLIDES[3]!.slide, frame)
  from.go(from.last, true)
  to.go(0, true)
  if (holds) {
    const sea = to.svg.querySelector('.tk-globe-sea')!
    sea.parentElement!.classList.add('tk-carried')
    sea.setAttribute('r', '123')
  }
  from.svg.querySelector<SVGTextElement>('text.tk-label')!.style.fill = INK
  if (stamped) {
    const corner = node('svg', { class: 'tk-corner' }, frame)
    node('rect', STAMP, node('g', { class: 'tk-label' }, corner))
  }
  const veil = veilIn(frame)
  const moment = TAKE.draw(veil)
  const draw = (ms: number): void => moment(ms / TAKE.duration, to.svg.parentElement!, from.svg.parentElement!)
  draw(0)

  return {
    art: to.svg.querySelector('.tk-globe-sea')!.parentElement!,
    draw: draw,
    incoming: to.svg.parentElement!,
    veil: veil
  }
}

/**
 * The veil's group of the pier seen from overhead: the water, the deck, each
 * pile's two tops, and the sensor.
 */
function planOf(veil: SVGSVGElement): SVGGElement {
  return [...veil.querySelectorAll('g')].find(group => group.querySelectorAll(':scope > rect').length === 9)!
}

const shapesOf = (plan: SVGGElement): number[][] =>
  [...plan.children].map(mark => ['x', 'y', 'width', 'height', 'rx'].map(name => Number(mark.getAttribute(name))))

describe('the move up over the pier and out to the Earth', () => {
  test('opens on slide 3’s deck and swings every part to its place seen from overhead', () => {
    const { draw, veil } = carried()
    const width = G.deck[1] - G.deck[0]
    const opening = shapesOf(planOf(veil))[1]
    draw(1400)
    const plan = planOf(veil)

    expect(opening).toStrictEqual([G.deck[0], G.deckY, width, 22, 0])
    expect(shapesOf(plan)).toStrictEqual([
      [-60, -60, 1720, 1020, 0],
      [G.deck[0], 408, width, 84, 3],
      ...G.piles.flatMap(x => [
        [x - 3, 413, 22, 22, 11],
        [x - 3, 465, 22, 22, 11]
      ]),
      [G.deck[1] + 26, 439, 22, 22, 11]
    ])
    expect([...plan.children].slice(2, 8).map(top => top.getAttribute('fill'))).toStrictEqual(
      G.piles.flatMap(() => [INK, INK])
    )
  })
})

describe('slide 4’s globe under the move out to the Earth', () => {
  test('copies slide 4’s globe while the pier rests overhead, ahead of the pull back', () => {
    const { draw, veil } = carried()
    const earth = () => planOf(veil).previousElementSibling!.childElementCount
    const opening = earth()
    draw(1400)

    expect([opening, earth()]).toStrictEqual([0, 1])
  })

  test('lands on slide 4’s globe, drawn without washes, in place of the pier', () => {
    const { art, draw, incoming, veil } = carried()
    draw(TAKE.duration - 1)
    const plan = planOf(veil)
    const earth = plan.previousElementSibling as SVGGElement

    expect(earth.getAttribute('transform')).toContain('scale(1.0000)')
    expect(earth.querySelectorAll('circle').length).toBeGreaterThan(0)
    expect(veil.querySelectorAll('[fill^="url"]')).toHaveLength(0)
    expect([earth.style.opacity, plan.style.opacity, incoming.style.opacity, art.style.visibility]).toStrictEqual([
      '1',
      '0',
      '1',
      'hidden'
    ])
  })

  test.for([
    { copies: 1, holds: true },
    { copies: 0, holds: false }
  ])('copies the globe off slide 4 itself where it holds its carried look: $holds', ({ copies, holds }) => {
    const { draw, veil } = carried(holds)
    draw(1400)
    expect(veil.querySelectorAll('circle[r="123"]')).toHaveLength(copies)
  })
})

describe('the speaker’s corner through the move to slide 4', () => {
  test('draws whole up to the speaker’s portrait and stamp', () => {
    const { veil } = carried(false, true)
    const clip = veil.querySelector('clipPath path[clip-rule="evenodd"]')!
    const outline = clip.getAttribute('d')!

    expect(veil.querySelector('g[clip-path]')!.getAttribute('clip-path')).toBe(`url(#${clip.parentElement!.id})`)
    expect(outline.match(/M/gu)).toHaveLength(3)
    expect(outline).toContain('M1248 767.5h76')
  })

  test('is left unclipped on a stage with no speaker', () => {
    expect(carried().veil.querySelector('g[clip-path]')).toBeNull()
  })
})
