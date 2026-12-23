// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/tried-said.ts'
import { TRIED } from '../../../../../../docs/classroom/presentations/2.0/slides/tried.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { test } from '../../../../common/presentations/stage.ts'

/**
 * How long `beat` has stood `second` seconds into the recording.
 */
const elapsed = (second: number, beat: number): number => Math.max(0, second - RECORDING.starts[beat]!)

/**
 * The slide drawn `at` seconds on the recording's clock.
 */
function seeked(at: number): SVGSVGElement {
  const host = document.createElement('div')
  document.body.append(host)
  const scene = new Scene(host, TRIED, { elapsed })
  onTestFinished(() => {
    scene.dispose()
  })
  scene.go(
    RECORDING.starts.findLastIndex(start => at >= start),
    true,
    at * 1000
  )
  scene.frame(at * 1000)
  return scene.svg
}

/**
 * The line of type on `svg` whose words open with `words`.
 */
const line = (svg: SVGSVGElement, words: string): Element =>
  [...svg.querySelectorAll('text')].find(text => text.textContent.startsWith(words))!

describe('slide 11', () => {
  test('counts the judged corrections from just before their beat opens', () => {
    expect(line(seeked(3.3), '11 ').textContent).toBe('11 JUDGED')
  })

  test.for([
    ['Every test', 48.8, '0.49'],
    ['SHARED ERROR', 47.2, '0.00'],
    ['SHARED ERROR', 47.32, '0.49'],
    ['0.8 cm', 41.06, '0.49']
  ] as const)('fades %s in over the whole of its rise, at %s s', ([words, at, opacity]) => {
    expect(line(seeked(at), words).getAttribute('opacity')).toBe(opacity)
  })

  test('rules the season’s zero line before its beat opens', () => {
    expect(seeked(15.5).querySelector('path[d="M750 448H950"]')!.getAttribute('opacity')).toBe('1')
  })

  test('starts the fold a quarter second before the floor’s beat', () => {
    const held = line(seeked(37.79), '4 held').parentElement!.parentElement!
    expect(held.getAttribute('transform')).toBe('translate(-94.7 4.1)')
  })

  test('dims a picture along a swell that is whole halfway', () => {
    const opacities = [48.77, 49.13, 49.5].map(at =>
      seeked(at).querySelector('g[transform^="translate(96 "]')!.getAttribute('opacity')
    )
    expect(opacities).toEqual(['1.00', '0.45', '1.00'])
  })
})
