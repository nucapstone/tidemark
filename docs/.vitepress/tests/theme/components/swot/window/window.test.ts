// @vitest-environment happy-dom
import { PAUSES, polygon }      from '@tidemark/kit/drawing'
import { DOMWrapper, mount }    from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { WINDOW }                from '../../../../../lib/shared/schedule/window.ts'
import { mapDrawingOf, mapOf }   from '../../../../../theme/components/swot/window/map.tsx'
import { phasesOf }              from '../../../../../theme/components/swot/window/parts.ts'
import { WindowSearch }          from '../../../../../theme/components/swot/window/window.tsx'
import { after, resizing, test } from '../../../../common/harness/mounting.ts'
import { offScaleIn }            from '../../../../common/harness/served.ts'

/**
 * The search on the page, its figure laid 688 pixels wide on the screen,
 * beside its grip and the grip’s track.
 */
function shown() {
  const widget = mount(WindowSearch, { attachTo: document.body })
  vi.spyOn(widget.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 688, 900))
  const grip  = widget.find('[role=slider]')
  const track = new DOMWrapper(widget.find('svg[aria-label="The whole search on one grip"]').element)
  ;(track.element as Element).setPointerCapture = () => {}
  return { grip, track, widget }
}

/** The word of the read the key lights. */
const lit = (widget: ReturnType<typeof mount>): string => widget.find('[data-read] .text-ink').text()

describe('the search’s grip', () => {
  test('opens in the run, reading on', () => {
    const { grip, widget } = shown()
    expect([grip.attributes('aria-valuetext'), lit(widget), widget.text()]).toStrictEqual(['62 percent through the search', 'Run', expect.stringContaining('Still reading')])
  })

  test('draws the window once it is swept to the end, and how little the search read', async () => {
    const { grip, widget } = shown()
    await grip.trigger('keydown', { key: 'End' })
    expect([lit(widget), widget.find('path.pen-ink.stroke-2').exists(), widget.text()]).toStrictEqual(['Window', true, expect.stringMatching(/About [\d.]+ MB read/u)])
  })

  test('takes the search back to its probes at the start', async () => {
    const { grip, widget } = shown()
    await grip.trigger('keydown', { key: 'Home' })
    expect(lit(widget)).toBe('Probes')
  })

  test('sweeps to where a pointer presses its track', async () => {
    const { grip, track } = shown()
    await track.trigger('pointerdown', { button: 0, clientX: 22 + 644 / 2, pointerId: 1 })
    expect(grip.attributes('aria-valuetext')).toBe('50 percent through the search')
  })
})

describe('the search’s key', () => {
  test.each([['pointerenter', 'pointerleave'], ['focus', 'blur']])('lights the read a reader reaches by %s, and the one under way after %s', async (onto, off) => {
    const { widget } = shown()
    const probes     = widget.find('[data-read="0"]')
    await probes.trigger(onto)
    const reached = lit(widget)
    await probes.trigger(off)
    await after(PAUSES.reach)
    expect([reached, lit(widget)]).toStrictEqual(['Probes', 'Run'])
  })
})

describe('the search’s map', () => {
  test('draws the window where the search finds it, not the run', () => {
    const mapped = mapOf(688, 500)
    const { from, left, right, to } = WINDOW
    const drawn  = mount(() => mapDrawingOf(mapped, phasesOf(1), 'reach'))
    expect(drawn.find('path[opacity="var(--tm-opacity-100)"]').attributes('d'))
      .toBe(polygon([mapped.place(from, -left), mapped.place(to, -left), mapped.place(to, right), mapped.place(from, right)]))
  })

  test('stands taller on a phone', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(390)
    const narrow = Number(widget.find('svg').attributes('height'))
    await resize(688)
    expect(narrow / 390).toBeGreaterThan(Number(widget.find('svg').attributes('height')) / 688)
  })

  test.each([[0, 0], [0.6, 1], [1, 2]])('counts the read under way at %s through the search as read %s', (swept, now) => {
    expect(phasesOf(swept).now).toBe(now)
  })
})

describe('the widget as the server renders it', () => {
  test('holds the window search to a fixed count of places and declared opacities', async () => {
    expect(await offScaleIn(WindowSearch)).toStrictEqual([])
  })
})
