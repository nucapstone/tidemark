// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { heroStrip }                     from '../../lib/shared/hero.ts'
import { type Frame, frameAt, readings } from '../../lib/shared/strip.ts'
import { fmt }                           from '../../lib/shared/svg.ts'
import { painting }                      from '../../theme/components/marquee.ts'

/**
 * The strip as the page draws it, painted at one frame, so every mark a test
 * reads is the mark the drawing itself declares rather than one a stub names.
 */
const painted = (frame: Frame): Element => {
  document.body.innerHTML = heroStrip()
  const face = document.body.firstElementChild!
  painting(face)(frame)

  return face
}

const written = (face: Element, mark: string, named: string): (string | null)[] =>
  [...face.querySelectorAll(`.${mark}`)].map(node => node.getAttribute(named))

describe('painting the strip', () => {
  it('writes the surface, the sky it is clipped against, and the body beneath it', () => {
    const face = painted(frameAt(readings(), 1, 0))
    for (const mark of ['tm-trace', 'tm-sky', 'tm-body']) {
      expect(written(face, mark, 'd')[0]).toMatch(/^M-8 /u)
    }
  })

  it('stands the track where the pass has reached and shows the beam with it', () => {
    const frame = frameAt(readings(), 1, 0)
    const face  = painted(frame)
    expect(written(face, 'tm-track', 'd')[0]).toBe(frame.track)
    for (const mark of ['tm-beam', 'tm-lit']) {
      expect(written(face, mark, 'opacity')[0]).toBe(fmt(frame.shown))
    }
  })

  // The cone stands as long as the distance the gauge last read, so its wash has to end
  // where it does rather than at a height fixed when the plate was drawn.
  it('carries the cone its length and moves the wash that fades it with it', () => {
    const frame = frameAt(readings(), 1, 0)
    const face  = painted(frame)
    expect(written(face, 'tm-cone', 'd')[0]).toBe(frame.cone)
    expect(written(face, 'tm-fade', 'y2')[0]).toBe(fmt(frame.coneTo))
  })

  it('carries every pass its reading, its band, and the level it is holding', () => {
    const frame = frameAt(readings(), 1, 0)
    const face  = painted(frame)
    expect(written(face, 'tm-pin', 'cy')).toStrictEqual(frame.pins.map(pin => fmt(pin.y)))
    for (const mark of ['tm-leg', 'tm-shade']) {
      expect(written(face, mark, 'd').every(d => d!.startsWith('M'))).toBe(true)
    }
    expect(written(face, 'tm-bead', 'r').every(r => r !== null)).toBe(true)
  })

  // The glow rides the lit edge it sits under, and a hand-written plate that left the mark
  // out painted nothing here, so the pair is read off the drawing the page actually draws.
  it('lays each glow on the edge it lights, both from the stretch the pass has lit', () => {
    const frame = frameAt(readings(), 1, 0)
    const face  = painted(frame)
    expect(written(face, 'tm-glow', 'd')).toStrictEqual(frame.lit)
    expect(written(face, 'tm-edge', 'd')).toStrictEqual(frame.lit)
  })
})
