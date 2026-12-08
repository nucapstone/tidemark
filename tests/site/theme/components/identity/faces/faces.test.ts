// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { nextTick }               from 'vue'

import * as faces                                      from '../../../../../../docs/.vitepress/lib/shared/identity/faces.ts'
import { Faces, SAMPLE }                               from '../../../../../../docs/.vitepress/theme/components/identity/faces/faces.tsx'
import { optionsIn, pick, pickedIn, pressOn, stateOf } from '../../../../common/harness/controls.ts'
import { test }                                        from '../../../../common/harness/mounting.ts'

/**
 * The widget on the page, so the focus can move among its tiles.
 */
const placed = (): VueWrapper => mount(Faces, { attachTo: document.body })

/**
 * The words of each layer the widget shows, the rest being inert.
 */
const shown = (widget: VueWrapper): string[] =>
  widget.findAll('.tm-stack-layer:not([inert])').map(layer => layer.text())

describe('the faces widget', () => {
  test('sets a tile per face in the order a page sets them out, each named in its own face', () => {
    const tiles = optionsIn(placed())
    expect(tiles.map(tile => tile.find('span:not([aria-hidden])').text()))
      .toStrictEqual(faces.ORDER.map(kind => faces.FACES[kind].family))
    expect(tiles.map(tile => tile.attributes('style')))
      .toStrictEqual(faces.ORDER.map(kind => `font-family: ${faces.familyOf(kind)};`))
  })

  test('opens on the face of the words a reader is reading, setting the tagline in it', async () => {
    const widget = placed()
    await nextTick()
    const sample = widget.find<HTMLParagraphElement>('.tm-stack-layer:not([inert]) p')
    expect(pickedIn(widget).text()).toContain(faces.FACES.text.family)
    expect([sample.text(), sample.element.style.fontFamily]).toStrictEqual([SAMPLE, faces.familyOf('text')])
  })

  test('says what the picked face sets, linking its package to the page Fontsource keeps', async () => {
    const widget = placed()
    await pick(optionsIn(widget)[0]!)
    const title = faces.FACES[faces.ORDER[0]!]
    expect(shown(widget)).toStrictEqual([SAMPLE, `${title.sets}${title.package}`])
    expect(widget.find('.tm-stack-layer:not([inert]) a').attributes('href')).toBe(title.listing)
  })

  test.each([
    { key: 'Home', to: faces.ORDER[0]! },
    { key: 'End',  to: faces.ORDER.at(-1)! }
  ] as const)('walks from the text face to the $to face on $key', async ({ key, to }) => {
    const widget = placed()
    await pressOn(widget, key)
    expect(pickedIn(widget).text()).toContain(faces.FACES[to].family)
    expect(shown(widget)[1]).toContain(faces.FACES[to].sets)
  })

  test('keeps every sample and every face’s facts in stacks, so the page beneath stands still', () => {
    const stacks = placed().findAll('.tm-stack')
    expect(stacks.map(stack => stack.findAll('.tm-stack-layer').length))
      .toStrictEqual([faces.ORDER.length, faces.ORDER.length])
  })
})

describe('the faces widget’s look', () => {
  test('rings the picked tile alone, so the picked face reads at a glance', async () => {
    const widget = placed()
    const ringed = (): [boolean, string | undefined][] => optionsIn(widget)
      .map(tile => [tile.classes('on:ring-link'), tile.attributes('data-state')])
    expect(ringed()).toStrictEqual(faces.ORDER.map(kind => [true, stateOf(kind === 'text')]))
    await pick(optionsIn(widget)[0]!)
    expect(ringed()).toStrictEqual(faces.ORDER.map((_, index) => [true, stateOf(index === 0)]))
  })

  test('sets the sample at the type size the site declares for it, which shrinks with the card', () => {
    const sample = placed().find<HTMLParagraphElement>('.tm-stack-layer:not([inert]) p')
    expect([sample.classes('text-fit-sample'), sample.element.style.fontSize]).toStrictEqual([true, ''])
  })
})
