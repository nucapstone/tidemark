// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING, SAID } from '../../../../../../docs/classroom/presentations/2.0/slides/feedback-said.ts'
import { FEEDBACK } from '../../../../../../docs/classroom/presentations/2.0/slides/feedback.ts'
import { Pencil } from '../../../../../../docs/classroom/presentations/2.0/slides/pencil.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { staging, test } from '../../../../common/presentations/stage.ts'

/**
 * How far each letter stands from the one before, in the face a page holds
 * before its own loads and in that face once loaded.
 */
const FACE = { fallback: 10, loaded: 14 } as const

/**
 * Sets every line of words out at `advance` units a letter.
 */
function setIn(advance: number): void {
  const span = (text: Element) => advance * (text.textContent?.length ?? 0)
  vi.spyOn(SVGTextElement.prototype, 'getExtentOfChar').mockImplementation(function letter(this: Element, index) {
    return new DOMRect(
      Number(this.getAttribute('x') ?? 0) + advance * index,
      Number(this.getAttribute('y')),
      advance,
      20
    )
  })
  vi.spyOn(SVGTextElement.prototype, 'getComputedTextLength').mockImplementation(function long(this: Element) {
    return span(this)
  })
  vi.spyOn(SVGGraphicsElement.prototype, 'getBBox').mockImplementation(function box(this: Element) {
    const back = this.getAttribute('text-anchor') === 'end' ? span(this) : 0
    return new DOMRect(Number(this.getAttribute('x') ?? 0) - back, Number(this.getAttribute('y') ?? 0), span(this), 20)
  })
}

/**
 * Slide 5 drawn whole by one frame, as a change of slides draws the slide going
 * out, with the faces its words wait on loading when the returned call says.
 */
function drawnOnce(): { load: () => Promise<void>; scene: Scene } {
  const faces = Promise.withResolvers<void>()
  const fonts = { load: () => faces.promise, ready: Promise.resolve() }
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
  const host = document.createElement('div')
  document.body.append(host)
  const scene = new Scene(host, FEEDBACK, { elapsed: (seconds, beat) => seconds - RECORDING.starts[beat]! })
  onTestFinished(() => scene.dispose())
  scene.go(scene.last, true, RECORDING.total * 1000)
  return {
    async load() {
      faces.resolve()
      await flushPromises()
    },
    scene
  }
}

/**
 * What the pencil made, each generated id taken as its name.
 */
const marks = (scene: Scene): string[] =>
  [
    ...scene.svg.querySelectorAll(
      'text.tk-hand, path.tk-uncover, path.tk-stroke, .tk-fb-chip, .tk-fb-chip-words, .tk-fb-swath-bar'
    )
  ].map(part => part.outerHTML.replaceAll(/(tk[a-z]+)\d+/gu, '$1'))

/**
 * Whether each letter of each handwritten line is uncovered.
 */
function inked(scene: Scene): boolean {
  const words = [...scene.svg.querySelectorAll('text.tk-hand')]
  const letters = [...scene.svg.querySelectorAll('path.tk-uncover')]
  return (
    letters.length > 0 &&
    words.every(line => line.getAttribute('opacity') === '1') &&
    letters.every(letter => letter.getAttribute('visibility') === 'visible')
  )
}

describe('the pencil on a slide drawn by one frame', () => {
  test('reads every letter’s box before it writes the line’s mask', () => {
    staging()
    setIn(FACE.loaded)
    const { scene } = drawnOnce()
    const written = new Pencil(scene).write(80, 100, 'read first')
    const mask = [...scene.svg.querySelectorAll('mask')].at(-1)!
    const calls: string[] = []
    vi.spyOn(written.text, 'getExtentOfChar').mockImplementation(() => {
      calls.push('read')
      return new DOMRect(0, 0, FACE.loaded, 20)
    })
    for (const write of ['append', 'appendChild', 'replaceChildren'] as const) {
      const real = mask[write].bind(mask) as (...nodes: Node[]) => void
      vi.spyOn(mask, write).mockImplementation((...nodes: Node[]) => {
        calls.push('write')
        real(...nodes)
        return nodes[0]!
      })
    }
    written.fit()
    expect(calls).toContain('write')
    expect(calls.lastIndexOf('read')).toBeLessThan(calls.indexOf('write'))
  })

  test('measures each letter once where its face has loaded before the frame', async () => {
    staging()
    setIn(FACE.loaded)
    const { load, scene } = drawnOnce()
    await load()
    const words = [...scene.svg.querySelectorAll('text.tk-hand')].map(line => line.textContent)
    const letters = words.join('').replaceAll(' ', '').length
    expect(vi.mocked(SVGTextElement.prototype.getExtentOfChar)).toHaveBeenCalledTimes(letters)
  })
})

describe('the masks and words the pencil leaves on a slide', () => {
  test.for([
    ['unbegun', 0, false],
    ['part written', 0.5, true],
    ['whole', 2, false]
  ] as const)('wears a mask on a line that is %s: %s of its time, %s', ([, share, worn]) => {
    staging()
    setIn(FACE.loaded)
    const { scene } = drawnOnce()
    const written = new Pencil(scene).write(80, 100, 'ab')
    written.run(share * written.duration, 0)
    expect(written.text.hasAttribute('mask')).toBe(worn)
  })

  test.for([
    ['clear', 0, 'none'],
    ['shown', SAID.swot + 1, 'inline']
  ] as const)('holds the band’s masks out of the drawing while it is %s', ([, at, display]) => {
    staging()
    setIn(FACE.loaded)
    const host = document.createElement('div')
    document.body.append(host)
    const scene = new Scene(host, FEEDBACK, { elapsed: () => at })
    onTestFinished(() => scene.dispose())
    scene.go(0, true, 0)
    expect(scene.svg.querySelector('.tk-fb-water')!.closest('[display]')!.getAttribute('display')).toBe(display)
  })

  test('keeps its words, strokes, and chip, laid out in the face that loads after the frame', async () => {
    staging()
    setIn(FACE.loaded)
    const settled = drawnOnce()
    await settled.load()
    setIn(FACE.fallback)
    const late = drawnOnce()
    await flushPromises()
    expect(inked(late.scene)).toBe(true)
    setIn(FACE.loaded)
    await late.load()
    expect(inked(late.scene)).toBe(true)
    expect(marks(late.scene)).toEqual(marks(settled.scene))
  })
})
