// @vitest-environment happy-dom
import { type VueWrapper, mount }   from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick }                 from 'vue'

import { heroStrip }         from '../../../../../lib/shared/front/strip/hero.ts'
import * as strip            from '../../../../../lib/shared/front/strip/strip.ts'
import * as svg              from '../../../../../lib/shared/svg.ts'
import { PAUSES }            from '../../../../../lib/shared/timing.ts'
import { Marquee, painting } from '../../../../../theme/components/front/strip/marquee.ts'
import { test }              from '../../../../common/mounting.ts'

const FRAME = strip.frameAt(strip.readings(), 0.2, 0)
const STAMP = 'stamped'

/**
 * The strip as the page draws it, painted at a frame taken while the beam is
 * still coming in, so every mark a test reads differs from the one the plate
 * was rendered with.
 */
const painted = (): Element => {
  const face = plate()
  painting(face)(FRAME)

  return face
}

const plate = (): Element => {
  document.body.innerHTML = heroStrip()
  return document.body.firstElementChild!
}

/**
 * The strip painted at two frames in a row, a moment after a pass is crossed
 * and a pair of beads leaves it, with every pin's and bead's height stamped
 * over between the two, so a test reads which ones the second frame wrote.
 */
const repainted = (): { after: strip.Frame, before: strip.Frame, face: Element } => {
  const [before, after] = svg.range(1 / 60, 44 / 60, 1 / 60).map(strip.sweeping()).slice(-2)
  const face            = plate()
  const paint           = painting(face)
  paint(before!)
  face.querySelectorAll(`.${strip.hook('pin')}, .${strip.hook('bead')}`).forEach(node =>
    node.setAttribute('cy', STAMP))
  paint(after!)

  return { after: after!, before: before!, face }
}

const written = (face: Element, mark: strip.Hook, named: string): (string | null)[] =>
  [...face.querySelectorAll(`.${strip.hook(mark)}`)].map(node => node.getAttribute(named))

/**
 * The entry the strip lights, as the figure names it, beside the tile the key
 * lights with it.
 */
const lit = (drawn: VueWrapper): (string | undefined)[] =>
  [drawn.get('figure').attributes('data-lit'), drawn.find('.tm-key-lit').attributes('data-entry')]

/**
 * A pointer of `kind` crossing onto what `selector` finds in the strip, then
 * waiting as long as the strip waits to settle.
 */
const pointing = async (drawn: VueWrapper, selector: string, kind = 'mouse'): Promise<void> => {
  await drawn.get(selector).trigger('pointerover', { pointerType: kind })
  vi.advanceTimersByTime(PAUSES.strip)
  await nextTick()
}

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
      expect(written(face, mark, 'opacity')[0]).toBe(svg.fixed(FRAME.shown, 2))
    }
  })

  // The cone stands as long as the distance the gauge last read, so its wash ends where it does.
  it('carries the cone its length and moves the wash that fades it with it', () => {
    const face = painted()
    expect(written(face, 'cone', 'd')[0]).toBe(FRAME.cone)
    expect(written(face, 'fade', 'y2')[0]).toBe(svg.fmt(FRAME.coneTo))
  })

  it('carries every pass its reading, its band, and the level it is holding', () => {
    const face = painted()
    const legs = FRAME.pins.map(pin => pin.leg)
    expect(written(face, 'pin', 'cy')).toStrictEqual(FRAME.pins.map(pin => svg.fmt(pin.y)))
    expect([written(face, 'leg', 'd'), written(face, 'shade', 'd')]).toStrictEqual([legs, legs])
    expect(written(face, 'bead', 'r'))
      .toStrictEqual(FRAME.pins.flatMap(pin => pin.beads.map(bead => svg.fmt(bead.r))))
    expect(written(face, 'bead', 'r')).toHaveLength(FRAME.pins.length * strip.BEADS)
  })

  it('stands each letter of the callout at the height the chain sets it', () => {
    const face = painted()
    expect([written(face, 'h', 'y')[0], written(face, 'd', 'y')[0]])
      .toStrictEqual(FRAME.chain.letters.map(svg.fmt))
  })

  it('lays each glow on the edge it lights, both from the stretch the pass has lit', () => {
    const face = painted()
    expect(written(face, 'glow', 'd')).toStrictEqual(FRAME.lit)
    expect(written(face, 'edge', 'd')).toStrictEqual(FRAME.lit)
  })
})

describe('the marks an entry gathers', () => {
  // A group's opacity multiplies each mark's written one, where an opacity on the mark would replace it.
  it('names no entry on a mark whose opacity the page writes, only on the group around it', () => {
    const face = painted()
    expect(face.querySelectorAll('[opacity]').length).toBeGreaterThan(0)
    expect(face.querySelectorAll('[opacity][data-entry]')).toHaveLength(0)
  })
})

describe('painting a fade', () => {
  it('writes an opacity to the hundredth, so a fade runs out without stepping through tenths', () => {
    const face = painted()
    expect(written(face, 'halo', 'opacity')).toStrictEqual(FRAME.pins.map(pin => svg.fixed(pin.shown, 2)))
  })
})

describe('painting the strip again', () => {
  it('writes an attribute again only once its text has changed', () => {
    const { after, before, face } = repainted()
    const moved                   = after.pins.filter((pin, at) =>
      svg.fmt(pin.y) !== svg.fmt(before.pins[at]!.y))
    expect(written(face, 'pin', 'cy').filter(cy => cy !== STAMP))
      .toStrictEqual(moved.map(pin => svg.fmt(pin.y)))
  })

  it('leaves a bead at no opacity where it stood, and writes it again once it shows', () => {
    const { after, face } = repainted()
    const shown           = after.pins.flatMap(pin => pin.beads)
      .filter(bead => svg.fixed(bead.shown, 2) !== '0')
    expect(written(face, 'bead', 'cy').filter(cy => cy !== STAMP))
      .toStrictEqual(shown.map(bead => svg.fmt(bead.cy)))
  })
})

describe('the strip on the page', () => {
  test('sets the drawing on its plate and puts it on the browser’s clock', () => {
    const drawn = mount(Marquee)
    expect(drawn.find('.tm-strip-plate > svg').exists()).toBe(true)
    expect(globalThis.requestAnimationFrame).toHaveBeenCalled()
  })

  test('sets the key in a caption beneath the drawing', () => {
    expect(mount(Marquee).find('figcaption .tm-key-tiles').exists()).toBe(true)
  })

  test('holds its clock while the plate is off the screen, and takes it up again on return', async () => {
    const watching: ((entries: Partial<IntersectionObserverEntry>[]) => void)[] = []
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: (typeof watching)[number]) { watching.push(callback) }
      disconnect(): void {}
      observe(): void {}
    })
    const seen = async (isIntersecting: boolean): Promise<void> => {
      watching[0]!([{ isIntersecting, time: 0 }])
      await nextTick()
    }
    mount(Marquee)
    await nextTick()
    await seen(false)
    await seen(true)
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(2)
  })
})

describe('lighting an entry', () => {
  test('lights the entry a reader points at on the key, on the drawing and on the key alike', async () => {
    const drawn = mount(Marquee)
    await pointing(drawn, '.tm-key-tile[data-entry="d"]')
    expect(lit(drawn)).toStrictEqual(['d', 'd'])
  })

  test('lights the entry whose marks a reader points at on the drawing', async () => {
    const drawn = mount(Marquee)
    await pointing(drawn, `[data-entry="place"] .${strip.hook('pin')}`)
    expect(lit(drawn)).toStrictEqual(['place', 'place'])
  })

  test('lights nothing for a mark two entries share', async () => {
    const drawn = mount(Marquee)
    await pointing(drawn, '[data-entry="d z"]')
    expect(drawn.get('figure').attributes('data-lit')).toBeUndefined()
  })

  test('keeps an entry lit while the pointer crosses the gap onto the next one', async () => {
    const drawn = mount(Marquee)
    await pointing(drawn, '.tm-key-tile[data-entry="h"]')
    await drawn.get('.tm-key-tiles').trigger('pointerover', { pointerType: 'mouse' })
    vi.advanceTimersByTime(PAUSES.strip - 1)
    await nextTick()
    expect(drawn.get('figure').attributes('data-lit')).toBe('h')
    await pointing(drawn, '.tm-key-tile[data-entry="z"]')
    expect(lit(drawn)).toStrictEqual(['z', 'z'])
  })

  test.each([
    { kind: 'mouse', stays: undefined },
    { kind: 'touch', stays: 'pass'    }
  ])(
    'lights the whole drawing again once a $kind leaves the strip, unless it lifted off',
    async ({ kind, stays }) => {
      const drawn = mount(Marquee)
      await pointing(drawn, '.tm-key-tile[data-entry="pass"]', kind)
      await drawn.get('figure').trigger('pointerleave', { pointerType: kind })
      vi.advanceTimersByTime(PAUSES.strip)
      await nextTick()
      expect(drawn.get('figure').attributes('data-lit')).toBe(stays)
    }
  )
})
