// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { SCENE } from '../../../../../../docs/classroom/presentations/2.0/slides/casebook-data.ts'
import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/casebook-said.ts'
import { CASEBOOK } from '../../../../../../docs/classroom/presentations/2.0/slides/casebook.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { staging, test } from '../../../../common/presentations/stage.ts'

/**
 * A page sheet that sets every part of a drawing opaque, which outranks any
 * `opacity` attribute.
 */
const OPAQUE = 'svg g, svg circle, svg path, svg rect, svg text { opacity: 1 }'

/**
 * The seconds `beat` has run for once the recording's clock reads `seconds`.
 */
const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - RECORDING.starts[beat]!)

/**
 * The figures at the column's size that no part above them holds hidden.
 */
const figures = (svg: SVGSVGElement): string[] =>
  [...svg.querySelectorAll<SVGTextElement>('text.tk-fig')]
    .filter(text => text.style.fontSize === '140px')
    .filter(text => {
      for (let part: Element = text; part !== svg; part = part.parentElement!)
        if (Number(getComputedStyle(part).opacity || 1) === 0) return false
      return true
    })
    .map(text => text.textContent!)

/**
 * The slide drawn at `at` seconds of its recording, in the beat `beat`.
 */
function drawn(at: number, beat = RECORDING.starts.findLastIndex(start => at >= start)): SVGSVGElement {
  staging()
  const sheet = Object.assign(document.createElement('style'), { textContent: OPAQUE })
  const host = document.createElement('div')
  document.body.append(sheet, host)
  const scene = new Scene(host, CASEBOOK, { elapsed })
  onTestFinished(() => {
    scene.dispose()
  })
  scene.go(beat, true, at * 1000)
  return scene.svg
}

describe('slide 10 of the 2.0 talk', () => {
  test.for([
    { at: 0, shown: ['4'] },
    { at: 3.55, shown: ['4'] },
    { at: 11.7, shown: ['+73.3', '+79.8'] },
    { at: 16.9, shown: ['+73.3'] },
    { at: 27.6, shown: ['−39.3'] },
    { at: 35.75, shown: ['0.292'] },
    { at: 41.4, shown: ['≤ 1.6'] },
    { at: 52.4, shown: ['+79.8'] }
  ])('shows only the open figure and a figure in flight at $at s under an opaque page sheet', ({ at, shown }) => {
    expect(figures(drawn(at))).toStrictEqual(shown)
  })

  test('draws the sea bed behind the staff, whose board covers the shelf', () => {
    const svg = drawn(0)
    const shelf = svg.querySelector(`rect[height="10"][y="${SCENE.bed - 10}"]`)!
    const face = svg.querySelector(`rect[x="${SCENE.board[0]}"][y="${SCENE.top}"]`)!

    expect(shelf.compareDocumentPosition(face) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test.for([
    { at: 0.5, moved: 'translate(11.3px, 15.0px)' },
    { at: 2, moved: 'translate(0.0px, 0.0px)' }
  ])('draws the cover’s pins home on "turned" through their style at $at s', ({ at, moved }) => {
    const pins = drawn(at).querySelector('g[data-cover]')!.firstElementChild as SVGGElement

    expect(pins.style.transform).toBe(`${moved} scale(1.000, 1.000)`)
  })

  test.for([
    { beat: 1, figure: '+73.3' },
    { beat: 4, figure: '≤ 1.6' }
  ])('holds beat $beat at its end short of the next sheet’s turn', ({ beat, figure }) => {
    const svg = drawn(RECORDING.starts[beat + 1]!, beat)
    const sheet = [...svg.querySelectorAll('text.tk-fig')].find(text => text.textContent === figure)!

    expect(sheet.closest('g[style]')!.getAttribute('style')).toContain('transform: translate(0.0px, 0.0px)')
  })
})
