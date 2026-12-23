// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/feedback-said.ts'
import { FEEDBACK } from '../../../../../../docs/classroom/presentations/2.0/slides/feedback.ts'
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
    return new DOMRect(Number(this.getAttribute('x') ?? 0), Number(this.getAttribute('y') ?? 0), span(this), 20)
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
  [...scene.svg.querySelectorAll('text.tk-hand, path.tk-uncover, path.tk-stroke')].map(part =>
    part.outerHTML.replaceAll(/(tk[a-z]+)\d+/gu, '$1')
  )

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
  test('keeps its words and strokes, laid out in the face that loads after the frame', async () => {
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
