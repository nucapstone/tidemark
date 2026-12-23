// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import * as said from '../../../../../../docs/classroom/presentations/2.0/slides/closing-said.ts'
import { CLOSING } from '../../../../../../docs/classroom/presentations/2.0/slides/closing.ts'
import { quadOut, sprung } from '../../../../../../docs/classroom/presentations/2.0/slides/eased.ts'
import { framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

const { CUT, RECORDING, SAID } = said
const THIRD = said.taken(RECORDING.starts[2]!)

/** A share of a spring `seconds` after its release, as an attribute holds it. */
const spring = (seconds: number, bounce: number, length: number): string =>
  sprung(seconds, 0, bounce, length).toFixed(2)

/** The line of words on `svg` that opens on `start`. */
const words = (svg: SVGSVGElement, start: string): Element =>
  [...svg.querySelectorAll('text')].find(line => line.textContent!.startsWith(start))!

/** Each part's opacity at one of the take's seconds, partway through its entrance. */
const PARTS = [
  {
    at: SAID.question + 0.05,
    opacity: '0.66',
    part: 'a ring',
    read: (svg: SVGSVGElement) => svg.querySelector('circle[stroke="var(--tm-quiet)"]')!
  },
  {
    at: SAID.half - 0.05,
    opacity: spring(0.1, 0.35, 0.6),
    part: 'a hit’s fill',
    read: (svg: SVGSVGElement) => svg.querySelector('circle[fill="var(--tm-link)"]')!
  },
  {
    at: SAID.datum + 0.01,
    opacity: '0.66',
    part: 'a miss’s dashes',
    read: (svg: SVGSVGElement) => svg.querySelector('circle[stroke-dasharray]')!
  },
  {
    at: SAID.half + 0.5,
    opacity: spring(0.15, 0.18, 0.6),
    part: 'the hits’ label',
    read: (svg: SVGSVGElement) => words(svg, 'WITHIN')
  },
  {
    at: SAID.datum + 0.25,
    opacity: spring(0.15, 0.18, 0.6),
    part: 'the misses’ label',
    read: (svg: SVGSVGElement) => words(svg, '4 BIG')
  },
  {
    at: SAID.gauges + 0.05,
    opacity: spring(0.15, 0.18, 0.6),
    part: 'the answer',
    read: (svg: SVGSVGElement) => words(svg, '8 of')
  },
  {
    at: SAID.satellite + 0.15,
    opacity: spring(0.15, 0.18, 0.6),
    part: 'the line under the answer',
    read: (svg: SVGSVGElement) => words(svg, 'by satellite')
  },
  {
    at: SAID.release + 0.07,
    opacity: (1 - 0.75 ** 3).toFixed(2),
    part: 'the replay command',
    read: (svg: SVGSVGElement) => svg.querySelector('.tk-mono')!.parentElement!
  },
  {
    at: SAID.site + 0.19,
    opacity: spring(0.19, 0.24, 0.9),
    part: 'the address',
    read: (svg: SVGSVGElement) => words(svg, 'tidemark.fyi')
  },
  {
    at: THIRD + 0.15,
    opacity: quadOut(0.5).toFixed(2),
    part: 'the thanks’ first letter',
    read: (svg: SVGSVGElement) => words(svg, 'Thank').firstElementChild!
  },
  {
    at: SAID.baranes - 0.05,
    opacity: spring(0.15, 0.18, 0.6),
    part: 'the lab’s credit',
    read: (svg: SVGSVGElement) => words(svg, 'To Dr.')
  },
  {
    at: 0.69,
    opacity: '0.18',
    part: 'the chart',
    read: (svg: SVGSVGElement) => svg.querySelector('[data-mark=depth]')!.parentElement!
  }
]

/**
 * The slide as it draws the take's second `drawn`, on the beat its clock then
 * stands in.
 */
function drawnAt(drawn: number): SVGSVGElement {
  staging()
  const scene = staged(CLOSING, framed())
  const now = drawn - (drawn < CUT.at ? 0 : CUT.length)
  const beat = RECORDING.starts.findLastIndex(start => start <= now)
  scene.go(beat, false, 0)
  scene.frame((now - RECORDING.starts[beat]!) * 1000)
  return scene.svg
}

describe('slide 13’s parts', () => {
  test.for(PARTS)('brings $part in as strongly as the recording does', ({ at, opacity, read }) => {
    expect(read(drawnAt(at)).getAttribute('opacity')).toBe(opacity)
  })

  test('sets the thanks down on a spring a second long', () => {
    const title = words(drawnAt(THIRD + 0.2), 'Thank')
    const y = (20 * (1 - sprung(0.2, 0, 0.2, 1))).toFixed(1)
    expect(title.getAttribute('transform')).toBe(`translate(0.0 ${y}) scale(1.000 1.000)`)
  })
})
