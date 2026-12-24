// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { G } from '../../../../../../docs/classroom/presentations/2.0/slides/cutaway.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

const TAKE = GAPS[1]!

/**
 * The height the take's copy of the gauge sets its datum at.
 */
function datumHeight(veil: SVGSVGElement): number {
  const art = veil.querySelector('[data-mark=gauge]')!
  const [, ty, scale] = art
    .parentElement!.getAttribute('transform')!
    .match(/translate\([^ ]+ ([^)]+)\) scale\(([^)]+)\)/u)!
  const datum = art
    .querySelector('[data-close=datum]')!
    .getAttribute('d')!
    .match(/ ([\d.]+)H/u)![1]
  return Number(ty) + Number(scale) * Number(datum)
}

/**
 * The move from slide 2 to slide 3 laid over both slides, drawn at any
 * millisecond before its end.
 */
function carried() {
  staging()
  const frame = framed()
  const from = staged(SLIDES[1]!.slide, frame)
  const to = staged(SLIDES[2]!.slide, frame)
  from.go(from.last, true)
  to.go(0, true)
  const veil = veilIn(frame)
  const moment = TAKE.draw(veil)
  const draw = (ms: number): void => moment(ms / TAKE.duration, to.svg.parentElement!, from.svg.parentElement!)
  draw(0)

  return {
    art: from.svg.querySelector<SVGElement>('[data-mark=gauge]')!,
    draw: draw,
    part: (selector: string): SVGElement => to.svg.querySelector<SVGElement>(selector)!,
    slide: from.svg.parentElement!,
    veil: veil
  }
}

/**
 * The transform of the holder of the take's copy that `selector` finds.
 */
const grownBy = (veil: SVGSVGElement, selector: string): string =>
  veil.querySelector(selector)!.parentElement!.getAttribute('transform')!

describe('the gauge building the pier', () => {
  test('sinks slide 2 by 50 of the video’s 1080 lines', () => {
    const { draw, slide } = carried()
    draw(1080)

    expect(slide.style.transform).toBe('translateY(4.630%)')
  })

  test('paints each slide once into a layer of its own until the take ends', () => {
    const { draw, slide } = carried()
    draw(500)
    const during = slide.style.willChange
    draw(TAKE.duration)

    expect([during, slide.style.willChange]).toEqual(['transform, opacity', ''])
  })

  test('holds the seabed’s hatching back and leaves the datum line to the slide', () => {
    const { draw, part, veil } = carried()
    draw(1800)

    expect(part('.tk-line-hatch').style.visibility).toBe('hidden')
    expect(part('.tk-line-datum').style.visibility).toBe('')
    expect(veil.querySelector('.tk-line-hatch, .tk-line-datum')).toBeNull()
  })

  test.for(G.piles)('grows the pile at %d with its outline', x => {
    const { draw, veil } = carried()
    draw(1100)

    expect(grownBy(veil, `.tk-line-pile[d^="M${x} "]`)).toBe(grownBy(veil, `rect.tk-wood[x="${x}"]`))
  })

  test('grows the radar’s sounding out of the pier with the deck', () => {
    const { draw, veil } = carried()
    draw(1300)

    // The gauge carried over from slide 2 has a cone of its own.
    expect(grownBy(veil, '.tk-measurement .tk-cone')).toBe(grownBy(veil, '.tk-line-deck'))
  })
})

describe('the gauge carried into the pier', () => {
  test('clears slide 2’s gauge, the lines that set their own visibility with it', () => {
    const { art, draw } = carried()
    draw(200)

    expect(art.style.opacity).toBe('0')
  })

  test('writes the gauge’s word as it is spelled', () => {
    const { veil } = carried()

    expect(veil.querySelector<SVGTextElement>('[data-mark=gauge] text')!.style.textTransform).toBe('none')
  })

  test('seats the gauge’s datum on the pier’s bed', () => {
    const { draw, veil } = carried()
    draw(TAKE.duration - 1)
    expect(datumHeight(veil)).toBeCloseTo(G.bed, 0)
  })
})
