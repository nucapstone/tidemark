// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING, SAID } from '../../../../../../docs/classroom/presentations/2.0/slides/tried-said.ts'
import { TRIED } from '../../../../../../docs/classroom/presentations/2.0/slides/tried.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { test } from '../../../../common/presentations/stage.ts'

/**
 * How long `beat` has stood `second` seconds into the recording.
 */
const elapsed = (second: number, beat: number): number => Math.max(0, second - RECORDING.starts[beat]!)

/**
 * The scene of the slide, drawn `at` seconds on the recording's clock.
 */
function drawn(at: number): Scene {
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
  return scene
}

/**
 * The slide drawn `at` seconds on the recording's clock.
 */
const seeked = (at: number): SVGSVGElement => drawn(at).svg

/**
 * The line of type on `svg` whose words open with `words`.
 */
const line = (svg: SVGSVGElement, words: string): Element =>
  [...svg.querySelectorAll('text')].find(text => text.textContent.startsWith(words))!

/**
 * The attribute `name` of the one mark `selector` finds, `at` seconds in.
 */
const read = (at: number, selector: string, name: string): string =>
  seeked(at).querySelector(selector)!.getAttribute(name)!

describe('slide 11', () => {
  test('spans each beat exactly as long as the edited talk does', () => {
    const voiced = TALK.voices![10]![0]!
    const opens = [voiced, ...TALK.slides[10]!.slice(1), TALK.slides[11]![0]!].map(
      second => +(second - voiced).toFixed(2)
    )
    expect([...RECORDING.starts, RECORDING.total]).toEqual(opens)
  })

  test.for([
    [2.9, '0 JUDGED'],
    [3.8, '27 JUDGED']
  ] as const)('counts the judged corrections from their word, at %s s', ([at, words]) => {
    expect(line(seeked(at), words).textContent).toBe(words)
  })

  test('writes nothing again while the recording’s second stands', () => {
    const scene = drawn(3.8)
    const count = line(scene.svg, '27 JUDGED').querySelector('tspan')!
    const words = count.firstChild
    scene.frame(3800)
    expect(count.firstChild).toBe(words)
  })

  test.for([
    ['SHRINKING', 0.98, '0.49'],
    ['SHRINKING', 46.045, '0.50'],
    ['Every test', 46.435, '0.49'],
    ['SHARED ERROR', 44.8, '0.00'],
    ['SHARED ERROR', 44.98, '0.49'],
    ['0.8 cm', 38.88, '0.49'],
    ['HELPED BAR HARBOR', 34.335, '0.51']
  ] as const)('fades %s over the whole of its move, at %s s', ([words, at, opacity]) => {
    expect(line(seeked(at), words).getAttribute('opacity')).toBe(opacity)
  })
})

describe("slide 11's marks", () => {
  test('draws a ribbon halfway from the bar halfway through its wipe', () => {
    expect(read(SAID.n4 - 0.3 + 0.55, 'clipPath[id*="rb-held"] rect', 'width')).toBe('155.0')
  })

  test.for([
    [0.12, 'scale(2.600)'],
    [0.75, 'scale(0.926)']
  ] as const)('springs a pin’s ring past its size, %s s after the name', ([after, scale]) => {
    const ring = 'clipPath[id*="loc-held"]'
    const svg = seeked(SAID.seavey + after)
    const tile = svg.querySelector(ring)!.parentElement!.parentElement!
    expect(tile.querySelector('circle[r="9"]')!.getAttribute('transform')).toContain(scale)
  })

  test.for([
    [2.3, 'M750.0 448.0'],
    [3.3, 'M750.0 451.9']
  ] as const)('sets the failed waves running %s s after six', ([after, start]) => {
    expect(seeked(SAID.six + after).querySelector(`path[stroke-width="3"][d^="${start}"]`)).not.toBeNull()
  })

  test('rules the season’s zero line before its beat opens', () => {
    expect(read(14.85, 'path[d="M750 448H950"]', 'opacity')).toBe('1')
  })

  test('starts the fold just before the floor’s beat', () => {
    const held = line(seeked(35.79), '4 held').parentElement!.parentElement!
    expect(held.getAttribute('transform')).toBe('translate(-185.0 8.0)')
  })

  test('dims a picture to the bottom of its dip and back', () => {
    const opacities = [46.37, 46.72, 47.07].map(at => read(at, 'g[transform^="translate(96 "]', 'opacity'))
    expect(opacities).toEqual(['1.00', '0.45', '1.00'])
  })
})
