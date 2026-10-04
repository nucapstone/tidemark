// @vitest-environment happy-dom
import { DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, it }               from 'vitest'
import { nextTick }                           from 'vue'

import { heroStrip }           from '../../../../../lib/shared/front/strip/hero.ts'
import * as strip              from '../../../../../lib/shared/front/strip/strip.ts'
import * as svg                from '../../../../../lib/shared/svg.ts'
import { PAUSES }              from '../../../../../lib/shared/timing.ts'
import { Marquee, painting }   from '../../../../../theme/components/front/strip/marquee.ts'
import { after, seeing, test } from '../../../../common/mounting.ts'

/**
 * The events a finger's touch ends on, where a tap lifts off where it landed
 * and a touch that scrolls the page ends when the browser cancels it.
 */
const ENDINGS = { scrolls: ['pointercancel'], taps: ['pointerup', 'click'] } as const
const FRAME   = strip.frameAt(strip.readings(), 0.2, 0)
const PIN     = `.tm-strip-plate [data-entry="place"] .${strip.hook('pin')}`
const STAMP   = 'stamped'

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
const repainted = (): { earlier: strip.Frame, face: Element, later: strip.Frame } => {
  const [earlier, later] = svg.range(1 / 60, 44 / 60, 1 / 60).map(strip.sweeping()).slice(-2)
  const face             = plate()
  const paint            = painting(face)
  paint(earlier!)
  face.querySelectorAll(`.${strip.hook('pin')}, .${strip.hook('bead')}`).forEach(node =>
    node.setAttribute('cy', STAMP))
  paint(later!)

  return { earlier: earlier!, face, later: later! }
}

const written = (face: Element, mark: strip.Hook, named: string): (string | null)[] =>
  [...face.querySelectorAll(`.${strip.hook(mark)}`)].map(node => node.getAttribute(named))

/**
 * What `selector` finds on the page, where the strip is set.
 */
const found = (selector: string): DOMWrapper<Element> => new DOMWrapper(document.querySelector(selector)!)

/**
 * The entry the strip lights, as the figure names it, beside every tile the key
 * lights with it.
 */
const lit = (): (string | undefined)[] => [
  found('figure').attributes('data-lit'),
  ...[...document.querySelectorAll<HTMLElement>('.tm-key-lit')].map(one => one.dataset.entry)
]

/**
 * A pointer of `kind` crossing onto what `selector` finds, then waiting as long
 * as the strip waits to settle.
 */
const pointing = async (selector: string, kind = 'mouse'): Promise<void> => {
  await found(selector).trigger('pointerover', { pointerType: kind })
  await after(PAUSES.strip)
}

/**
 * The strip on the page itself, where a press anywhere reaches the window.
 */
const placed = (): VueWrapper => mount(Marquee, { attachTo: document.body })

/**
 * The selector of the tile the key sets for `entry`.
 */
const tile = (entry: strip.KeyEntry): string => `.tm-key-tile[data-entry="${entry}"]`

/**
 * A finger landing on what `selector` finds and ending as `finger` says, then
 * leaving the key's caption where it landed inside it, since `pointerleave`
 * never bubbles, and waiting as long as the strip waits to settle. Each event
 * is dispatched as its `trigger` is called, so they reach the strip in order.
 */
const touching = async (selector: string, finger: keyof typeof ENDINGS = 'taps'): Promise<void> => {
  const spot = found(selector)
  await Promise.all(['pointerover', 'pointerdown', ...ENDINGS[finger]].map(type =>
    spot.trigger(type, { pointerType: 'touch' })))
  if (spot.element.closest('figcaption')) {
    await found('figcaption').trigger('pointerleave', { pointerType: 'touch' })
  }
  await after(PAUSES.strip)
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
    const { earlier, face, later } = repainted()
    const moved                    = later.pins.filter((pin, at) =>
      svg.fmt(pin.y) !== svg.fmt(earlier.pins[at]!.y))
    expect(written(face, 'pin', 'cy').filter(cy => cy !== STAMP))
      .toStrictEqual(moved.map(pin => svg.fmt(pin.y)))
  })

  it('leaves a bead at no opacity where it stood, and writes it again once it shows', () => {
    const { face, later } = repainted()
    const shown           = later.pins.flatMap(pin => pin.beads)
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
    const seen = seeing()
    mount(Marquee)
    await nextTick()
    await seen(false)
    await seen(true)
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(2)
  })
})

describe('pointing at the drawing', () => {
  test.each([
    { gesture: 'a mouse points at', reach: pointing },
    { gesture: 'a finger taps',     reach: touching }
  ])('lights nothing where $gesture a mark of the drawing', async ({ reach }) => {
    placed()
    await reach(PIN)
    expect(lit()).toStrictEqual([undefined])
  })
})

describe('lighting an entry with a mouse or a pen that hovers', () => {
  test.each(['mouse', 'pen'])('lights the entry whose tile a %s points at', async kind => {
    placed()
    await pointing(tile('d'), kind)
    expect(lit()).toStrictEqual(['d', 'd'])
  })

  test('keeps an entry lit while the pointer crosses the gap onto the next one', async () => {
    placed()
    await pointing(tile('h'))
    await found('.tm-key-tiles').trigger('pointerover', { pointerType: 'mouse' })
    await after(PAUSES.strip - 1)
    expect(found('figure').attributes('data-lit')).toBe('h')
    await pointing(tile('z'))
    expect(lit()).toStrictEqual(['z', 'z'])
  })

  test('lights the whole drawing a beat after a mouse rests between two tiles', async () => {
    placed()
    await pointing(tile('h'))
    await pointing('.tm-key-tiles')
    expect(lit()).toStrictEqual([undefined])
  })

  test.each(['mouse', 'pen'])('lights the whole drawing a beat after a %s leaves the key', async kind => {
    placed()
    await pointing(tile('pass'), kind)
    await found('figcaption').trigger('pointerleave', { pointerType: kind })
    await after(PAUSES.strip - 1)
    expect(found('figure').attributes('data-lit')).toBe('pass')
    await after(1)
    expect(lit()).toStrictEqual([undefined])
  })
})

describe('lighting an entry with a finger', () => {
  test('lights nothing where a finger lands on a tile and moves the page', async () => {
    placed()
    await touching(tile('d'), 'scrolls')
    expect(lit()).toStrictEqual([undefined])
  })

  test('keeps the entry a finger taps lit once the finger lifts off its tile', async () => {
    placed()
    await touching(tile('h'))
    expect(lit()).toStrictEqual(['h', 'h'])
  })

  test.each([
    { next: 'h', where: 'the tile it lit' },
    { next: 'z', where: 'another tile'    }
  ] as const)('lights the tile the next tap lands on where that is $where', async ({ next }) => {
    placed()
    await touching(tile('h'))
    await touching(tile(next))
    expect(lit()).toStrictEqual([next, next])
  })

  test('keeps the entry a finger tapped lit where the next press on its tile moves the page', async () => {
    placed()
    await touching(tile('h'))
    await touching(tile('h'), 'scrolls')
    expect(lit()).toStrictEqual(['h', 'h'])
  })

  test.each([
    { press: PIN,             where: 'on the drawing'    },
    { press: '.tm-key-tiles', where: 'between two tiles' },
    { press: tile('z'),       where: 'on another tile'   },
    { press: 'body',          where: 'off the strip'     }
  ])('lets the entry a finger tapped go once the next press lands $where', async ({ press }) => {
    placed()
    await touching(tile('place'))
    await touching(press, 'scrolls')
    expect(lit()).toStrictEqual([undefined])
  })
})
