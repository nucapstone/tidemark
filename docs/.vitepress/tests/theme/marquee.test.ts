// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { heroStrip }         from '../../lib/shared/hero.ts'
import * as strip            from '../../lib/shared/strip.ts'
import { fmt }               from '../../lib/shared/svg.ts'
import { marquee, painting } from '../../theme/components/marquee.ts'
import { test }              from '../common/mounting.ts'

const FRAME = strip.frameAt(strip.readings(), 0.2, 0)

/**
 * The strip as the page draws it, painted at a frame taken while the beam is
 * still coming in, so every mark a test reads differs from the one the plate
 * was rendered with.
 */
const painted = (): Element => {
  document.body.innerHTML = heroStrip()
  const face = document.body.firstElementChild!
  painting(face)(FRAME)

  return face
}

const written = (face: Element, mark: strip.Hook, named: string): (string | null)[] =>
  [...face.querySelectorAll(`.${strip.hook(mark)}`)].map(node => node.getAttribute(named))

describe('painting the strip', () => {
  it('writes the surface, the sky it is clipped against, and the body beneath it', () => {
    const face = painted()
    expect((['trace', 'sky', 'body'] as const).map(mark => written(face, mark, 'd')[0]))
      .toStrictEqual([FRAME.trace, FRAME.sky, FRAME.body])
  })

  it('stands the track where the pass has reached and shows the beam with it', () => {
    const face = painted()
    expect(written(face, 'track', 'd')[0]).toBe(FRAME.track)
    for (const mark of ['beam', 'lit'] as const) {
      expect(written(face, mark, 'opacity')[0]).toBe(fmt(FRAME.shown))
    }
  })

  // The cone stands as long as the distance the gauge last read, so its wash ends where it does.
  it('carries the cone its length and moves the wash that fades it with it', () => {
    const face = painted()
    expect(written(face, 'cone', 'd')[0]).toBe(FRAME.cone)
    expect(written(face, 'fade', 'y2')[0]).toBe(fmt(FRAME.coneTo))
  })

  it('carries every pass its reading, its band, and the level it is holding', () => {
    const face = painted()
    const legs = FRAME.pins.map(pin => pin.leg)
    expect(written(face, 'pin', 'cy')).toStrictEqual(FRAME.pins.map(pin => fmt(pin.y)))
    expect([written(face, 'leg', 'd'), written(face, 'shade', 'd')]).toStrictEqual([legs, legs])
    expect(written(face, 'bead', 'r'))
      .toStrictEqual(FRAME.pins.flatMap(pin => pin.beads.map(bead => fmt(bead.r))))
    expect(written(face, 'bead', 'r')).toHaveLength(FRAME.pins.length * strip.BEADS)
  })

  it('stands each letter of the callout at the height the chain sets it', () => {
    const face = painted()
    expect([written(face, 'h', 'y')[0], written(face, 'd', 'y')[0]])
      .toStrictEqual(FRAME.chain.letters.map(fmt))
  })

  it('lays each glow on the edge it lights, both from the stretch the pass has lit', () => {
    const face = painted()
    expect(written(face, 'glow', 'd')).toStrictEqual(FRAME.lit)
    expect(written(face, 'edge', 'd')).toStrictEqual(FRAME.lit)
  })
})

describe('the strip on the page', () => {
  test('sets the drawing on its plate and puts it on the browser’s clock', () => {
    const drawn = mount({ render: marquee })
    expect(drawn.find('.tm-strip-plate > svg').exists()).toBe(true)
    expect(globalThis.requestAnimationFrame).toHaveBeenCalled()
  })
})
