// @vitest-environment happy-dom
import { DOMWrapper, mount }    from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { Tides, framed }                  from '../../../../../../docs/.vitepress/theme/components/studies/water/tide.tsx'
import { VanDeCasteele }                  from '../../../../../../docs/.vitepress/theme/components/studies/water/water.tsx'
import { frames, resizing, seeing, test } from '../../../../common/harness/mounting.ts'
import { offScaleIn }                     from '../../../../common/harness/served.ts'

/**
 * The diagram on the page, its drawing laid `across` by `down` pixels on the
 * screen at its own size, beside its two handles.
 */
function shown() {
  const widget  = mount(VanDeCasteele, { attachTo: document.body })
  const drawing = widget.find('svg[role=group]').element as SVGSVGElement
  vi.spyOn(drawing, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 688, 348))
  const [later, taller] = widget.findAll('[role=slider]')
  for (const handle of [later!, taller!]) (handle.element as Element).setPointerCapture = () => {}
  return { later: later!, taller: taller!, widget }
}

/** The shape the row lights. */
const lit = (widget: ReturnType<typeof mount>): string => widget.find('.border-rule.wash-ink\\/6').text()

describe('the two tides', () => {
  test('open on the pixels’ tide standing taller, its diagram a slope', () => {
    const { taller, widget } = shown()
    expect([lit(widget), taller.attributes('aria-valuetext')]).toStrictEqual(['Slope', 'The pixels’ tide stands 30 percent taller'])
  })

  test('draw a loop once the pixels’ tide runs later', async () => {
    const { later, widget } = shown()
    await later.trigger('keydown', { key: 'End' })
    expect([lit(widget), later.attributes('aria-valuetext')]).toStrictEqual(['Loop', 'The pixels’ tide runs 11 percent of a tide apart'])
  })

  test('draw a vertical line once both read the same water', async () => {
    const { taller, widget } = shown()
    await Promise.all(Array.from({ length: 15 }, () => taller.trigger('keydown', { key: 'ArrowLeft' })))
    expect(lit(widget)).toBe('Vertical line')
  })

  test('hold the tide on time where a drag lands near it', async () => {
    const { later } = shown()
    await new DOMWrapper(later.element).trigger('pointerdown', { button: 0, clientX: 14 + 372 / 6, clientY: 100, pointerId: 1 })
    expect(later.attributes('aria-valuetext')).toBe('The pixels’ tide runs 0 percent of a tide apart')
  })

  test('raise the pixels’ tide to where a drag holds its crest', async () => {
    const { taller } = shown()
    await new DOMWrapper(taller.element).trigger('pointerdown', { button: 0, clientX: 300, clientY: 0, pointerId: 1 })
    expect(taller.attributes('aria-valuetext')).toBe('The pixels’ tide stands 60 percent taller')
  })
})

describe('a pair of tides', () => {
  test('stands the pixels’ tide taller and later than the gauge’s, the gap the one less the other', () => {
    const tides = new Tides(0.3, 0.2)
    expect(tides.pixels(Math.PI / 4)).toBeCloseTo(0.718, 3)
    expect(tides.gap(Math.PI / 4)).toBeCloseTo(0.011, 3)
  })

  test('opens the rising arm at the gauge’s low water, the gap across and the gauge’s level up', () => {
    const frame = framed(0, 0, 240, 244, 1.2)
    expect(new Tides(0.3).arm(true, frame).split(' ').slice(0, 2)).toStrictEqual(['M90', '222'])
  })
})

describe('the moment on the diagram', () => {
  test('moves the pen and the bar on as the drawing plays', async () => {
    const seen       = seeing()
    const { widget } = shown()
    await seen(true)
    const pen   = widget.find('circle.fill-ink').element as SVGCircleElement
    const start = pen.cy.baseVal.value
    frames(2)
    expect(pen.cy.baseVal.value).not.toBe(start)
  })

  test('stands the diagram beneath the curves on a phone, with no rule across to it', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(342)
    const narrow = [widget.find('svg[role=group]').attributes('viewBox'), widget.find('.dash-guide.pen-quiet').exists()]
    await resize(688)
    expect([narrow, widget.find('line.dash-guide').exists()]).toStrictEqual([['0 0 342 508', false], true])
  })
})

describe('the widget as the server renders it', () => {
  test('holds the van de Casteele sweep to a fixed count of places and declared opacities', async () => {
    expect(await offScaleIn(VanDeCasteele)).toStrictEqual([])
  })
})
