// @vitest-environment happy-dom
import { DURATIONS }                               from '@tidemark/kit/drawing'
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }                    from 'vitest'
import { nextTick }                                from 'vue'

import * as emblems                          from '../../../../../lib/shared/identity/emblems.ts'
import * as palette                          from '../../../../../lib/shared/identity/palette.ts'
import { WIDGETS }                           from '../../../../../lib/shared/identity/schemas.ts'
import { Emblems }                           from '../../../../../theme/components/identity/emblems/emblems.ts'
import { optionsIn, pick, pickedIn, stepOn } from '../../../../common/harness/controls.ts'
import { after, test }                       from '../../../../common/harness/mounting.ts'

const LOGO  = palette.EMBLEMS['docs/assets/logo.svg'].size
const TITLE = palette.EMBLEMS['docs/assets/title.svg'].size

/**
 * The size the held mark is drawn at, as the style on it writes it.
 */
const held = (widget: VueWrapper): string | undefined => widget.find('.tm-emblems-held').attributes('style')

/**
 * Picks the mark `name` names by its name beneath the window.
 */
async function picking(widget: VueWrapper, name: string): Promise<void> {
  await pick(optionsIn(widget).find(chip => chip.text() === name)!)
}

/**
 * The widget on the page, so the focus can move among its names and onto its
 * handle.
 */
const placed = (): VueWrapper => mount(Emblems, { attachTo: document.body })

const slider = (widget: VueWrapper): DOMWrapper<Element> => widget.find('[role=slider]')

describe('the window the marks are set in', () => {
  test.each([
    { at: 'the tab',            path: 'docs/public/favicon.svg', within: '.tm-browser-tab'       },
    { at: 'the favorites',      path: 'docs/assets/touch.svg',   within: '.tm-browser-favorites' },
    { at: 'the navigation bar', path: 'docs/assets/logo.svg',    within: '.tm-browser-nav'       },
    { at: 'the page',           path: 'docs/assets/title.svg',   within: '.tm-browser-hero'      }
  ] as const)('sets $path on $at at the size it rests at', ({ path, within }) => {
    const { shown, side } = palette.EMBLEMS[path].size
    expect(placed().find(`${within} .tm-emblems-mark`).attributes('style')).toBe(`${side}: ${shown}px;`)
  })

  test('sets each mark as an image of its own file, in the colors its own sheet gives it', () => {
    const widget = placed()
    expect(widget.findAll('.tm-emblems-mark').map(mark => mark.attributes('src')).toSorted())
      .toStrictEqual(emblems.PATHS.map(path => emblems.SOURCES[path]).toSorted())
  })

  test('marks a mark the pointer rests on in the window, until the pointer leaves it', async () => {
    const widget = placed()
    const title  = widget.find('.tm-browser-hero .tm-emblems-mark')
    await title.trigger('pointerenter')
    expect(title.attributes()).toHaveProperty('data-peeked')
    await title.trigger('pointerleave')
    expect(title.attributes()).not.toHaveProperty('data-peeked')
  })

  test('reads as one picture, its marks hidden inside it', () => {
    const drawn = placed().find('.tm-browser')
    expect([drawn.attributes('role'), drawn.attributes('aria-label')])
      .toStrictEqual(['img', 'A browser window showing each mark where the site sets it'])
    expect(drawn.findAll('.tm-emblems-mark').map(mark => mark.attributes('aria-hidden')))
      .toStrictEqual(Object.keys(palette.EMBLEMS).map(() => 'true'))
  })
})

describe('the names beneath the window', () => {
  test('name each mark as one radio of a group, holding the first the palette files', () => {
    const widget = placed()
    const names  = Object.keys(palette.EMBLEMS).map(path => path.slice(path.lastIndexOf('/') + 1))
    expect(optionsIn(widget).map(chip => chip.text())).toStrictEqual(names)
    expect(pickedIn(widget).text()).toBe('logo.svg')
    expect(widget.findAll('.tm-emblems-dim')).toHaveLength(names.length - 1)
  })

  test('hold the spotlight on the mark picked by its name or clicked in the window', async () => {
    const widget = placed()
    await picking(widget, 'title.svg')
    expect(widget.find('.tm-browser-hero .tm-emblems-mark').classes()).toContain('tm-emblems-held')
    await widget.find('.tm-browser-tab .tm-emblems-mark').trigger('click')
    expect(pickedIn(widget).text()).toBe('favicon.svg')
  })

  test.each([
    { off: 'pointerleave', on: 'pointerenter' },
    { off: 'focusout',     on: 'focusin'      }
  ])('mark a mark in the window from $on on its name until $off', async ({ off, on }) => {
    const widget = placed()
    const chip   = widget.findAll('.tm-emblems-name')[1]!
    const peeked = () => widget.findAll('[data-peeked]').map(one => one.classes()[0])
    await chip.trigger(on)
    expect(peeked()).toStrictEqual(['tm-emblems-mark', 'tm-emblems-name'])
    await chip.trigger(off)
    expect(peeked()).toStrictEqual([])
  })

  test('take a mark back to the size it rests at', async () => {
    const widget = placed()
    await stepOn(slider(widget), 'End')
    await widget.find('.tm-emblems-resets .tm-stack-layer:not([inert]) .tm-button').trigger('click')
    expect(held(widget)).toBe(`height: ${LOGO.shown}px;`)
  })
})

describe('the handle on the spotlight’s corner', () => {
  test('reads as a slider over the held mark’s sizes, in pixels', async () => {
    const widget = placed()
    const read   = () => ['aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']
      .map(name => slider(widget).attributes(name))
    expect(read()).toStrictEqual(['logo.svg height', `${LOGO.least}`, `${LOGO.most}`, `${LOGO.shown}`,
      `${LOGO.shown} pixels`])
    await picking(widget, 'title.svg')
    expect(read()).toStrictEqual(['title.svg width', `${TITLE.least}`, `${TITLE.most}`, `${TITLE.shown}`,
      `${TITLE.shown} pixels`])
  })

  test.each([
    { key: 'ArrowUp',    name: 'logo.svg',  to: `height: ${LOGO.shown + WIDGETS.emblems.steps.height}px;` },
    { key: 'ArrowRight', name: 'title.svg', to: `width: ${TITLE.shown + WIDGETS.emblems.steps.width}px;`  },
    { key: 'Home',       name: 'title.svg', to: `width: ${TITLE.least}px;`                         },
    { key: 'End',        name: 'logo.svg',  to: `height: ${LOGO.most}px;`                          }
  ])('resizes $name on $key', async ({ key, name, to }) => {
    const widget = placed()
    await picking(widget, name)
    await stepOn(slider(widget), key)
    expect(held(widget)).toBe(to)
  })

  test.each([
    { name: 'logo.svg',  to: `height: ${LOGO.shown + WIDGETS.emblems.gain.height * 5}px;` },
    { name: 'title.svg', to: `width: ${TITLE.shown + WIDGETS.emblems.gain.width * 10}px;`  }
  ])('resizes $name by how far the pointer travels from where the drag began', async ({ name, to }) => {
    const widget = placed()
    await picking(widget, name)
    await slider(widget).trigger('pointerdown', { button: 0, clientX: 100, clientY: 100, pointerId: 1 })
    await slider(widget).trigger('pointermove', { clientX: 110, clientY: 105, pointerId: 1 })
    expect(held(widget)).toBe(to)
  })

})

describe('the spotlight on the held mark', () => {
  test('stands over the held mark as it measures against the window', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 30, 22, 12))
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 10, 600, 300))
    const widget = placed()
    await nextTick()
    const spot   = widget.find('.tm-emblems-spot')
    expect(spot.attributes()).toMatchObject({ 'data-placed': '' })
    expect(spot.attributes('style')).toBe(
      '--tm-emblems-height: 12px; --tm-emblems-width: 22px; --tm-emblems-x: 30px; --tm-emblems-y: 20px;'
    )
  })

  test('says the held mark’s size beside the handle', async () => {
    const widget = placed()
    await stepOn(slider(widget), 'ArrowDown')
    expect(widget.find('.tm-emblems-readout').text()).toBe(`${LOGO.shown - WIDGETS.emblems.steps.height} px`)
  })

  test('drops the marks’ easing while a drag holds one, so the mark follows the pointer', async () => {
    const widget = placed()
    await slider(widget).trigger('pointerdown', { button: 0, clientX: 0, clientY: 0, pointerId: 1 })
    expect(widget.classes()).toContain('tm-emblems-dragging')
    await slider(widget).trigger('pointerup', { pointerId: 1 })
    expect(widget.classes()).not.toContain('tm-emblems-dragging')
  })

  test('follows its mark directly while the mark resizes, and a beat after', async () => {
    const widget = placed()
    await stepOn(slider(widget), 'ArrowUp')
    expect(widget.find('.tm-emblems-spot').classes()).toContain('tm-emblems-tracking')
    await after(DURATIONS.settle)
    expect(widget.find('.tm-emblems-spot').classes()).not.toContain('tm-emblems-tracking')
  })
})
