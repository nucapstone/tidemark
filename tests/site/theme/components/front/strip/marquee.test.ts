// @vitest-environment happy-dom
import * as svg                      from '@tidemark/kit/drawing'
import { mount }                     from '@vue/test-utils'
import { describe, expect, it }      from 'vitest'
import { type StyleValue, nextTick } from 'vue'

import { heroStrip }         from '../../../../../../docs/.vitepress/lib/shared/front/strip/hero.ts'
import * as strip            from '../../../../../../docs/.vitepress/lib/shared/front/strip/strip.ts'
import { Marquee, painting } from '../../../../../../docs/.vitepress/theme/components/front/strip/marquee.tsx'
import { THEMED }            from '../../../../common/drawing/drawn.ts'
import { seeing, test }      from '../../../../common/harness/mounting.ts'
import { declaredBy }        from '../../../../common/sheet/declared.ts'

const FRAME = strip.frameAt(strip.readings(), 0.2, 0)
const STAMP = 'stamped'

/**
 * The step of the opacity scale the catalog's map dims a gauge to, read off
 * the rule that matches a gauge marked as dimmed.
 */
const DIMMED = THEMED.rules
  .find(rule => rule.names('tr-gauge') && rule.attributes.some(({ name }) => name === 'data-dim'))!
  .declared.find(one => one.name === 'opacity')!.reads[0]!.replace('--tm-opacity-', '')

/**
 * What the strip's plate lays beneath its drawing, as its own style declares
 * it.
 */
const laid = (): ReturnType<typeof declaredBy> =>
  declaredBy(mount(Marquee).findComponent({ name: 'Plate' }).vm.$attrs.style as StyleValue)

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


describe('painting the strip', () => {
  it('writes the surface, the sky it is clipped against, and the body beneath it', () => {
    const face = painted()
    expect((['trace', 'sky', 'body'] as const).map(mark => written(face, mark, 'd')[0]))
      .toStrictEqual([FRAME.trace, FRAME.sky, FRAME.body])
  })

  it('stands the track where the pass has reached and shows the beam with it', () => {
    const face = painted()
    expect(written(face, 'track', 'd')[0]).toBe(FRAME.track)
    expect((['beam', 'lit'] as const).map(mark => written(face, mark, 'opacity')[0]))
      .toStrictEqual([svg.fixed(FRAME.shown, 2), svg.fixed(FRAME.shown, 2)])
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

  it('floats each lantern where the water stands under it on the frame', () => {
    expect(written(painted(), 'lantern', 'transform')).toStrictEqual(FRAME.lanterns)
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
    expect(drawn.find('figure > div > svg.tr').exists()).toBe(true)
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

describe('the sheer surface the strip lays', () => {
  test('lays the sheer surface under the plate, falling back on the page’s own ground', async () => {
    expect((await laid())['border-image-source']?.fallbacksOf('--tm-sheer')).toStrictEqual([['--vp-c-bg']])
  })

  test('eases the surface in above the drawing and out below it over the length it stands past the plate', async () => {
    const laying  = await laid()
    const [eased] = laying['border-image-outset']!.reads
    expect([laying['border-image-source']!.reads.filter(name => name === eased), laying['border-image-slice']?.values])
      .toStrictEqual([[eased, eased], ['fill']])
  })

  test('starts the key’s tiles where the surface beneath the drawing has eased out', async () => {
    const [eased] = (await laid())['border-image-outset']!.reads
    expect(mount(Marquee).get('figure').classes()).toContain(eased!.replace('--tm-space-', 'gap-'))
  })
})

describe('lighting an entry of the strip’s key', () => {
  test('dims every mark the key names by as much as the catalog’s map dims a gauge', () => {
    expect(mount(Marquee).get('figure > div').classes()).toContain(`**:data-dim:opacity-${DIMMED}`)
  })

  test.for(strip.ENTRIES)('keeps every mark of %s whole while a reader points at it, and dims the rest', async (entry) => {
    const drawn = mount(Marquee, { attachTo: document.body })
    await drawn.get(`[data-entry="${entry}"].tm-key-tile`).trigger('pointerover', { pointerType: 'mouse' })
    await nextTick()
    const marks = drawn.findAll('figure > div [data-entry]')
    expect(marks.filter(mark => mark.attributes('data-dim') === undefined)
      .filter(mark => !mark.attributes('data-entry')!.split(' ').includes(entry))).toStrictEqual([])
    expect(marks.filter(mark => mark.attributes('data-dim') !== undefined)).not.toStrictEqual([])
    drawn.unmount()
  })
})
