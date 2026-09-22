// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { heroStrip }                from '../../lib/shared/hero.ts'
import { BEADS, frameAt, readings } from '../../lib/shared/strip.ts'
import { fmt }                      from '../../lib/shared/svg.ts'
import { marquee, painting }        from '../../theme/components/marquee.ts'
import { mounted, test }            from '../common/mounting.ts'

const FRAME = frameAt(readings(), 1, 0)

/**
 * The strip as the page draws it, painted at one frame, so every mark a test
 * reads is the mark the drawing itself declares rather than one a stub names.
 */
const painted = (): Element => {
  document.body.innerHTML = heroStrip()
  const face = document.body.firstElementChild!
  painting(face)(FRAME)

  return face
}

const written = (face: Element, mark: string, named: string): (string | null)[] =>
  [...face.querySelectorAll(`.${mark}`)].map(node => node.getAttribute(named))

describe('painting the strip', () => {
  it('writes the surface, the sky it is clipped against, and the body beneath it', () => {
    const face = painted()
    for (const mark of ['tm-trace', 'tm-sky', 'tm-body']) {
      expect(written(face, mark, 'd')[0]).toMatch(/^M-8 /u)
    }
  })

  it('stands the track where the pass has reached and shows the beam with it', () => {
    const face = painted()
    expect(written(face, 'tm-track', 'd')[0]).toBe(FRAME.track)
    for (const mark of ['tm-beam', 'tm-lit']) {
      expect(written(face, mark, 'opacity')[0]).toBe(fmt(FRAME.shown))
    }
  })

  // The cone stands as long as the distance the gauge last read, so its wash has to end
  // where it does rather than at a height fixed when the plate was drawn.
  it('carries the cone its length and moves the wash that fades it with it', () => {
    const face = painted()
    expect(written(face, 'tm-cone', 'd')[0]).toBe(FRAME.cone)
    expect(written(face, 'tm-fade', 'y2')[0]).toBe(fmt(FRAME.coneTo))
  })

  it('carries every pass its reading, its band, and the level it is holding', () => {
    const face = painted()
    expect(written(face, 'tm-pin', 'cy')).toStrictEqual(FRAME.pins.map(pin => fmt(pin.y)))
    for (const mark of ['tm-leg', 'tm-shade']) {
      expect(written(face, mark, 'd').every(d => d!.startsWith('M'))).toBe(true)
    }
    expect(written(face, 'tm-bead', 'r'))
      .toStrictEqual(FRAME.pins.flatMap(pin => pin.beads.map(bead => fmt(bead.r))))
    expect(written(face, 'tm-bead', 'r')).toHaveLength(FRAME.pins.length * BEADS)
  })

  it('stands each letter of the callout at the height the chain sets it', () => {
    const face = painted()
    expect([written(face, 'tm-h', 'y')[0], written(face, 'tm-d', 'y')[0]])
      .toStrictEqual(FRAME.chain.letters.map(fmt))
  })

  // The glow rides the lit edge it sits under, and a hand-written plate that left the mark
  // out painted nothing here, so the pair is read off the drawing the page actually draws.
  it('lays each glow on the edge it lights, both from the stretch the pass has lit', () => {
    const face = painted()
    expect(written(face, 'tm-glow', 'd')).toStrictEqual(FRAME.lit)
    expect(written(face, 'tm-edge', 'd')).toStrictEqual(FRAME.lit)
  })
})

describe('the strip on the page', () => {
  test('sets the drawing on its plate and puts it on the browser’s clock', () => {
    const { host } = mounted({ render: marquee })
    expect(host.querySelector('.tm-strip-plate > svg')).not.toBeNull()
    expect(globalThis.requestAnimationFrame).toHaveBeenCalled()
  })
})
