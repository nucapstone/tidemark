// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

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

describe('slide 10 of the 2.0 talk', () => {
  test.for([
    { at: 0, shown: ['4'] },
    { at: 3.6, shown: ['4'] },
    { at: 12.14, shown: ['+73.3', '+79.8'] },
    { at: 17.7, shown: ['+73.3'] },
    { at: 28.9, shown: ['−39.3'] },
    { at: 37.1, shown: ['0.292'] },
    { at: 43.05, shown: ['≤ 1.6'] },
    { at: 54.3, shown: ['+79.8'] }
  ])('shows only the open figure and a figure in flight at $at s under an opaque page sheet', ({ at, shown }) => {
    staging()
    const sheet = Object.assign(document.createElement('style'), { textContent: OPAQUE })
    const host = document.createElement('div')
    document.body.append(sheet, host)
    const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - RECORDING.starts[beat]!)
    const scene = new Scene(host, CASEBOOK, { elapsed })
    onTestFinished(() => {
      scene.dispose()
    })
    const beat = RECORDING.starts.findLastIndex(start => at >= start)
    scene.go(beat, true, at * 1000)

    expect(figures(scene.svg)).toStrictEqual(shown)
  })
})
