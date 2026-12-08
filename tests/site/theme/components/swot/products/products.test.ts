// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h }                      from 'vue'

import * as data      from '../../../../../../docs/.vitepress/lib/shared/data/products.ts'
import { PassMap }    from '../../../../../../docs/.vitepress/theme/components/swot/products/map.tsx'
import { paintOf }    from '../../../../../../docs/.vitepress/theme/components/swot/products/paint.ts'
import { PassesKept } from '../../../../../../docs/.vitepress/theme/components/swot/products/products.tsx'
import * as harness   from '../../../../common/harness/mounting.ts'
import { offScaleIn } from '../../../../common/harness/served.ts'

const { test } = harness

const EXPERT = data.PRODUCTS.find(({ grid }) => grid === data.COARSE)!
const RINGED = 'A ring is a Level 2 sample holding no good Level 3 value.'
/**
 * The map a tablet's column takes, a pixel of which is ten meters.
 */
const FRAME: data.Frame = { km: 7, tall: 350, wide: 700 }

const mapIn = (widget: VueWrapper) => widget.get('svg[role=img][aria-label*="samples in view"]')

/**
 * Picks `product` on the widget through its radio.
 */
const picking = (widget: VueWrapper, product: data.Product) =>
  widget.findAll('input[type=radio]')[data.PRODUCTS.indexOf(product)]!.trigger('click')

const ringsIn = (widget: VueWrapper) => mapIn(widget).findAll('[data-part=lone] circle')

describe('the passes kept', () => {
  test('opens on Level 3, its samples painted in its own steps of color and ringed', () => {
    const widget = mount(PassesKept)
    const card   = widget.get('input:checked').element.closest('label')!
    expect(card.textContent).toContain(data.OPENS.name)
    expect(mapIn(widget).attributes('aria-label')).toMatch(/^Level 3\b.*: \d+ samples in view/u)
    expect(ringsIn(widget).length).toBeGreaterThan(0)
    expect(widget.text()).toContain(RINGED)
  })

  test('names each product over its grid, its reach, and the size of a part', () => {
    const cards = mount(PassesKept).findAll('label').map(card => card.text().replaceAll('\u{A0}', ' '))
    expect(cards).toStrictEqual(data.PRODUCTS.map(product =>
        `${product.name}${data.spelled(product.grid)} grid · `
      + `${data.spelled(product.reach)} reach · ${data.sizeOf(product)}`))
  })

  test('draws each product’s icon as the samples one 2 km cell of its grid holds', () => {
    const icons = mount(PassesKept).findAll('label svg')
    expect(icons.map(icon => [icon.attributes('aria-label'), icon.findAll('circle').length])).toStrictEqual([
      ['1 sample in one 2 km cell', 1],
      ['64 samples in one 2 km cell', 64],
      ['64 samples in one 2 km cell', 64]
    ])
  })

  test('reads the scale of Level 3 in centimeters either side of none', () => {
    const text = mount(PassesKept).text()
    expect(text).toContain('−60 cm0 cm+60 cm')
    expect(text).toContain('Level 3 · AVISO')
  })
})

describe('the product a reader picks', () => {
  test('draws with its level’s words and scale, and no ring', async () => {
    const widget = mount(PassesKept, { attachTo: document.body })
    await picking(widget, EXPERT)
    expect(mapIn(widget).attributes('aria-label')).toContain(EXPERT.name)
    expect(ringsIn(widget)).toStrictEqual([])
    expect(widget.text()).toContain('Level 2 · PO.DAAC')
    expect(widget.text()).toContain(data.LEVELS.l2.read(data.SPAN))
    expect(widget.text()).not.toContain(RINGED)
    expect(mapIn(widget).findAll('rect.stroke-raised').length).toBeGreaterThan(0)
  })

  test('counts the samples in view, and sets a part’s size against the largest', async () => {
    const widget  = mount(PassesKept, { attachTo: document.body })
    const largest = data.PRODUCTS.find(({ part }) => part === data.MOST)!
    await picking(widget, EXPERT)
    const readout = widget.get('[aria-live=polite]')
    const count   = /: (\d+) samples/u.exec(mapIn(widget).attributes('aria-label')!)![1]
    expect(readout.text()).toBe(`${count}samples in view${data.sizeOf(EXPERT)}a part of a pass`)
    expect(widget.get('.bg-hue').attributes('style')).not.toContain('width: 100%')
    await picking(widget, largest)
    expect(widget.get('.bg-hue').attributes('style')).toContain('width: 100%')
  })
})

describe('the passes kept as served', () => {
  test('folds what the page hands it shut as a table', () => {
    const widget = mount(PassesKept, { slots: { default: () => h('table', 'Every value') } })
    expect(widget.get('details table').text()).toBe('Every value')
  })

  test('serves every class from the declared values, and every coordinate rounded', async () => {
    expect(harness.overfineOn(mount(PassesKept))).toStrictEqual([])
    await expect(offScaleIn(PassesKept)).resolves.toStrictEqual([])
  })
})

describe('the passes kept on one column', () => {
  test.each([
    [559, 'gap-8', 125],
    [560, 'grid-cols-3', 200],
    [999, 'grid-cols-3', 200],
    [1000, 'gap-10', 200]
  ] as const)('lays the cards out on a column of %d pixels under %s', async (width, named, shape) => {
    const resize = harness.resizing()
    const widget = mount(PassesKept)
    await resize(width)
    const [, , wide, tall] = mapIn(widget).attributes('viewBox')!.split(' ').map(Number)
    expect(widget.get('[role=radiogroup]').classes()).toContain(named)
    expect(Math.round(wide! / tall! * 100)).toBe(shape)
  })

  test.each([[559, 0], [560, 3], [1000, 0]])('breaks facts on %d pixels %d times', async (width, breaks) => {
    const resize = harness.resizing()
    const widget = mount(PassesKept)
    await resize(width)
    expect(widget.findAll('label br')).toHaveLength(breaks)
  })

  test('keeps the room of the ring’s sentence on a phone where it draws none', async () => {
    const resize = harness.resizing()
    const widget = mount(PassesKept, { attachTo: document.body })
    await resize(330)
    const said = widget.findAll('span').find(span => span.text() === RINGED)!
    expect(said.classes('invisible')).toBe(false)
    await picking(widget, EXPERT)
    expect(said.classes('invisible')).toBe(true)
  })
})

describe('the map of a pass', () => {
  test.each(data.PRODUCTS)('paints every mark of $name as the step of its value', product => {
    const groups = mount(PassMap, { props: { frame: FRAME, product } }).findAll('[data-step]')
    const steps  = groups.map(group => Number(group.attributes('data-step')))
    expect(groups.length).toBeGreaterThan(0)
    expect(groups.map(group => group.attributes('style')))
      .toStrictEqual(steps.map(step => `fill: ${paintOf(step)};`))
  })

  test('turns each Expert cell to the pass’s grid and cuts the kept boxes out of them', () => {
    const drawn = mount(PassMap, { props: { frame: FRAME, product: EXPERT } })
    const cells = drawn.findAll('rect.stroke-raised')
    expect(cells.length).toBeGreaterThanOrEqual(data.inFrame(EXPERT, FRAME).length)
    const turns = cells.map(cell => /rotate\(([\d.-]+) /u.exec(cell.attributes('transform')!)![1])
    expect(new Set(turns).size).toBe(1)
    expect(drawn.findAll('rect.fill-raised')).toHaveLength(data.clearOf(FRAME).length)
  })

  test('draws no dot over the boxes it keeps clear', () => {
    const drawn  = mount(PassMap, { props: { frame: FRAME, product: data.OPENS } })
    const radius = data.radiusOf(data.OPENS.grid, FRAME)
    const dots   = data.inFrame(data.OPENS, FRAME).filter(({ at }) => data.isClear(at, radius, FRAME))
    expect(drawn.findAll('[data-step] circle')).toHaveLength(dots.length)
    expect(dots.length).toBeLessThan(data.inFrame(data.OPENS, FRAME).length)
  })
})
