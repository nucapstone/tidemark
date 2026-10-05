// @vitest-environment happy-dom
import { type VueWrapper, mount }                                       from '@vue/test-utils'
import { describe, expect, vi }                                         from 'vitest'
import { type Ref, defineComponent, h, nextTick, ref, shallowReactive } from 'vue'

/**
 * VitePress resolves a link against the site's own base only inside a build.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  withBase: (path: string) => `/under${path}`
}))

import * as miniature               from '../../../../../lib/shared/front/plate/miniature.ts'
import { SHAPE, type SectionPlate } from '../../../../../lib/shared/front/plate/schemas.ts'
import { fmt }                      from '../../../../../lib/shared/svg.ts'
import { Handover }                 from '../../../../../theme/components/front/reading-order/handover.ts'
import { Locator }                  from '../../../../../theme/components/front/reading-order/locator.ts'
import { test }                     from '../../../../common/mounting.ts'
import { PLATED, mapOf, platesOf }  from '../../../../common/plates.ts'

/**
 * A locator mounted beside a handover over the plates of the sections at
 * `indices`, with the water standing at the rung of the section at `at`.
 */
interface Located {
  at       : Ref<number>
  handover : Handover
  locator  : Locator
  plates   : Map<number, SectionPlate>
  wrapper  : VueWrapper
}

function located(at: number, ...indices: readonly number[]): Located {
  const section  = ref(at)
  const plate    = ref<HTMLElement>()
  const plates   = shallowReactive(platesOf(...indices))
  const handover = new Handover(plate, section)
  let locator!: Locator
  const wrapper = mount(defineComponent({
    setup: () => {
      locator = new Locator(handover, plates, section)
      return () => h('div', { ref: plate }, [locator.vnode(section.value)])
    }
  }), { attachTo: document.body })
  // happy-dom lays nothing out, so the miniature stands a hundred high, a pixel to each of its units.
  vi.spyOn(locator.map.value!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 46, SHAPE.height))
  handover.follow({ a: 0, v: 0, y: 0 }, 0)
  locator.draw(true)
  return { at: section, handover, locator, plates, wrapper }
}

/**
 * Where each row of `kind` the miniature keeps stands, as its top, its depth,
 * and its width.
 */
const drawnOf = (wrapper: VueWrapper, kind: miniature.RowKind): number[][] =>
  wrapper.findAll(`.tm-locator-${kind}`)
    .map(part => ['y', 'height', 'width'].map(name => Number(part.attributes(name))))

/**
 * Where each row of `kind` the miniature should stand, to the tenth the
 * miniature writes, padded to the rows it keeps with rows grown from nothing at
 * its foot.
 */
const shapedOf = (map: miniature.Miniature, kind: miniature.RowKind, kept: number): number[][] =>
  Array.from({ length: kept }, (_, index) => {
    const row = map.rowsOf(kind)[index] ?? { h: 0, w: 0, y: SHAPE.height - SHAPE.margin }
    return [row.y, row.h, row.w].map(value => Number(fmt(value)))
  })

const banded = (span: { h: number, y: number }): string =>
  `translate(0px, ${fmt(span.y)}px) scale(1, ${fmt(span.h)})`

const band = (wrapper: VueWrapper) => wrapper.get<SVGRectElement>('.tm-locator-band')

/**
 * Hands the plate toward the section at `to` with the water standing `share` of
 * the way between the two rungs, set a hundred apart.
 */
async function handing({ at, handover, locator }: Located, to: number, share: number): Promise<void> {
  at.value = to
  await nextTick()
  handover.follow({ a: 0, v: 0, y: 100 }, 0)
  handover.follow({ a: 0, v: 0, y: 100 * (1 - share) }, 0)
  locator.draw()
}

describe('the locator’s miniature', () => {
  test.for(miniature.ROW_KINDS)('keeps as many %s rows as the longest page a reached section holds', kind => {
    const { wrapper } = located(0, 0, 4, 5)
    expect(wrapper.findAll(`.tm-locator-${kind}`))
      .toHaveLength(Math.max(...[0, 4, 5].map(index => mapOf(index).rowsOf(kind).length)))
  })

  test.for(miniature.ROW_KINDS)('draws each %s row of the drawing’s page where it stands at rest', kind => {
    const { wrapper } = located(4, 0, 4)
    expect(drawnOf(wrapper, kind)).toStrictEqual(shapedOf(mapOf(4), kind, drawnOf(wrapper, kind).length))
  })

  test('reshapes every row between the two pages as the water travels, carrying the band', async () => {
    const located4 = located(0, 0, 4)
    await handing(located4, 4, 0.25)
    const between = mapOf(0).toward(mapOf(4), 0.25)
    expect(drawnOf(located4.wrapper, 'text'))
      .toStrictEqual(shapedOf(between, 'text', drawnOf(located4.wrapper, 'text').length))
    expect(located4.locator.map.value!.classList.contains('tm-locator-carried')).toBe(true)
    const [from, to] = [mapOf(0).span(mapOf(0).lit.head), mapOf(4).span(mapOf(4).lit.head)]
    expect(band(located4.wrapper).element.style.transform)
      .toBe(banded({ h: from.h + (to.h - from.h) / 4, y: from.y + (to.y - from.y) / 4 }))
  })

  test('stands on the new page with its band free to glide once the water reaches the rung', async () => {
    const located4 = located(0, 0, 4)
    await handing(located4, 4, 1)
    expect(drawnOf(located4.wrapper, 'lit')).toStrictEqual(shapedOf(mapOf(4), 'lit', 1))
    expect(located4.locator.map.value!.classList.contains('tm-locator-carried')).toBe(false)
  })

  test('draws the miniature once the reached section’s plate arrives with the water at rest', async () => {
    const { plates, wrapper } = located(0)
    plates.set(0, PLATED.get(0)!)
    await nextTick()
    expect(drawnOf(wrapper, 'lit')).toStrictEqual(shapedOf(mapOf(0), 'lit', 1))
  })

  test('lays the band over the stretch of the page the drawing sits in', () => {
    const { wrapper } = located(1, 1)
    expect(band(wrapper).element.style.transform).toBe(banded(mapOf(1).span(mapOf(1).lit.head)))
  })
})

describe('pointing along the locator', () => {
  /**
   * Points at the heading at `head` of the page the section at `at` holds its
   * drawing on.
   */
  async function pointing(at: number, head: number) {
    const anchor = located(at, at).wrapper.get<HTMLElement>('.tm-locator')
    await anchor.trigger('pointermove', { clientY: mapOf(at).heads[head]!.y + 0.5 })
    return anchor
  }

  test('names the heading over the stretch a reader points at, and opens the page there', async () => {
    const plate  = PLATED.get(0)!
    const head   = mapOf(0).heads[2]!
    const anchor = await pointing(0, 2)
    expect(anchor.get('.tm-locator-pointed').text()).toBe(`${head.text}Opens the page here`)
    expect(anchor.attributes('href')).toBe(`/under${plate.held.page.link}#${head.anchor}`)
    expect(anchor.classes('tm-locator-pointing')).toBe(true)
  })

  test('moves the band to the stretch a reader points at', async () => {
    expect((await pointing(3, 3)).get<SVGRectElement>('.tm-locator-band').element.style.transform)
      .toBe(banded(mapOf(3).span(3)))
  })

  test.for(['pointerleave', 'blur'])('lets go of the stretch once a reader %s', async event => {
    const anchor = await pointing(1, 1)
    await anchor.trigger(event)
    expect([anchor.classes('tm-locator-pointing'), anchor.get('.tm-locator-pointed').text()])
      .toStrictEqual([false, ''])
  })

  test('lets go of the stretch once the water rises to another section', async () => {
    const located1 = located(1, 1, 2)
    await located1.wrapper.get('.tm-locator').trigger('pointermove', { clientY: 50 })
    located1.at.value = 2
    await nextTick()
    expect(located1.wrapper.get('.tm-locator').classes('tm-locator-pointing')).toBe(false)
  })

  test('opens the page at the drawing’s own stretch while nobody points', () => {
    const plate = PLATED.get(1)!
    expect(located(1, 1).wrapper.get('.tm-locator').attributes('href'))
      .toBe(`/under${plate.held.page.link}#${mapOf(1).heads[mapOf(1).lit.head]!.anchor}`)
  })
})

describe('stepping through the locator', () => {
  const { heads, lit } = mapOf(0)

  test.for([
    { from: 'the drawing’s heading', key: 'ArrowDown', presses: 1, reaches: lit.head + 1     },
    { from: 'the drawing’s heading', key: 'ArrowUp',   presses: 1, reaches: lit.head - 1     },
    { from: 'the first heading',     key: 'ArrowUp',   presses: 9, reaches: 0                },
    { from: 'the last heading',      key: 'ArrowDown', presses: 9, reaches: heads.length - 1 }
  ])('steps with $key from $from, standing at the end of the page, and keeps the key from the page', async ({
    key,
    presses,
    reaches
  }) => {
    const anchor  = located(0, 0).wrapper.get('.tm-locator')
    const pressed = Array.from({ length: presses }, () =>
      new KeyboardEvent('keydown', { cancelable: true, key }))
    for (const press of pressed) anchor.element.dispatchEvent(press)
    await nextTick()
    expect(anchor.get('.tm-locator-pointed').text()).toBe(`${heads[reaches]!.text}Opens the page here`)
    expect(pressed.map(press => press.defaultPrevented)).toStrictEqual(pressed.map(() => true))
  })

  test('leaves every other key to the page', async () => {
    const anchor  = located(0, 0).wrapper.get('.tm-locator')
    const pressed = new KeyboardEvent('keydown', { cancelable: true, key: 'Enter' })
    anchor.element.dispatchEvent(pressed)
    await nextTick()
    expect([pressed.defaultPrevented, anchor.classes('tm-locator-pointing')]).toStrictEqual([false, false])
  })
})

describe('what the locator says', () => {
  test('says where each section’s drawing sits, a layer to each, showing the one the water rises to', () => {
    const layers = located(1, 0, 1).wrapper.findAll('.tm-locator-words .tm-reading-layer')
    expect(layers.map(layer => [layer.text(), layer.classes('tm-reading-shown')])).toStrictEqual([
      [`In ${PLATED.get(0)!.held.page.title}Distance and Survey`, false],
      [`In ${PLATED.get(1)!.held.page.title}The Two Filters`, true]
    ])
  })

  test('says a drawing standing in its page’s opening sits in its opening lines', () => {
    const where = located(2, 2).wrapper.get('.tm-locator-where').text()
    expect(where).toBe(`In ${PLATED.get(2)!.held.page.title}Its opening lines`)
  })
})
