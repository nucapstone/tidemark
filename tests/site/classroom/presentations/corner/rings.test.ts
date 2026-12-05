// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { CANVAS, Printing } from '../../../../../docs/classroom/presentations/corner/rings.ts'
import { holding, test }    from '../../../common/harness/mounting.ts'
import { voiced }           from '../../../common/presentations/audio.ts'
import { BLUE, canvases }   from '../../../common/presentations/stage.ts'

/**
 * A canvas the rings are drawn on, standing `width` wide on the page.
 */
function drawnOn(width: number = CANVAS.width): HTMLCanvasElement {
  canvases()
  const canvas = document.createElement('canvas')
  document.body.append(canvas)
  Object.defineProperty(canvas, 'clientWidth', { value: width })
  Object.defineProperty(canvas, 'clientHeight', { value: width * CANVAS.height / CANVAS.width })
  return canvas
}

/**
 * Rings tinted the stage's blue.
 */
function printing(): Printing {
  const rings = new Printing()
  rings.tint(BLUE)
  return rings
}

/**
 * The rings printed from `levels`, one a frame sixty a second, drawn on
 * `canvas`, beside how many rings the last frame filled.
 */
function spoken(
  rings  : Printing,
  canvas : HTMLCanvasElement,
  levels : readonly number[],
  voice  = voiced()
): number {
  const fill = vi.spyOn(canvas.getContext('2d')!, 'fill')
  levels.forEach((level, frame) => {
    fill.mockClear()
    voice.level = level
    rings.draw(canvas, 1000 * frame / 60, voice, { alpha: 1, size: 1 })
  })
  return fill.mock.calls.length
}

describe('the rings the voice prints', () => {
  test('prints a ring on each syllable’s onset, the rings traveling out until they fade', () => {
    const canvas = drawnOn()
    const rings  = printing()
    rings.fit(canvas)
    const said = [0.1, 0.1, 0.7, 0.7, 0.7, 0.7, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.7, 0.7, 0.7]
    const two  = spoken(rings, canvas, said)
    const none = spoken(rings, canvas, Array.from({ length: 200 }, () => 0))
    expect([two, none]).toStrictEqual([2, 0])
  })

  test('takes no syllable from a voice that only hums along', () => {
    expect(spoken(printing(), drawnOn(), Array.from({ length: 30 }, () => 0.5))).toBe(0)
  })

  test('takes no syllable from the voice while the site’s drawings hold', async () => {
    await holding()
    expect(spoken(printing(), drawnOn(), [0.1, 0.1, 0.7, 0.7])).toBe(0)
  })

  test('sizes the canvas’s pixels to the box it stands in at the screen’s density', () => {
    const canvas = drawnOn(160)
    vi.stubGlobal('devicePixelRatio', 2)
    new Printing().fit(canvas)
    expect([canvas.width, canvas.height]).toStrictEqual([320, 300])
  })

  test('keeps its colors where the blue cannot be read, and draws on no canvas without a context', () => {
    const rings = new Printing()
    rings.tint('not a color')
    const bare = document.createElement('canvas')
    vi.spyOn(bare, 'getContext').mockReturnValue(null)
    expect(() => { rings.draw(bare, 0, voiced(0.7), { alpha: 1, size: 1 }) }).not.toThrow()
  })
})
