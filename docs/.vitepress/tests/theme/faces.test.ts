// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { TAGLINE } from '../../lib/shared/constants.ts'
import * as faces  from '../../lib/shared/faces.ts'
import { Faces }   from '../../theme/components/faces.ts'
import { test }    from '../common/mounting.ts'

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
    const tiles = placed().findAll('.tm-faces-tile')
    expect(tiles.map(tile => tile.find('.tm-faces-name').text()))
      .toStrictEqual(faces.ORDER.map(kind => faces.FACES[kind].family))
    expect(tiles.map(tile => tile.attributes('style')))
      .toStrictEqual(faces.ORDER.map(kind => `font-family: ${faces.familyOf(kind)};`))
  })

  test('opens on the face of the words a reader is reading, setting the tagline in it', () => {
    const widget = placed()
    const sample = widget.find('.tm-stack-layer:not([inert]) .tm-faces-sample')
    expect(widget.find('.tm-faces-tile[aria-checked=true]').text()).toContain(faces.FACES.text.family)
    expect([sample.text(), sample.attributes('style')])
      .toStrictEqual([TAGLINE, `font-family: ${faces.familyOf('text')};`])
  })

  test('says what the picked face sets, linking its package to the page Fontsource keeps', async () => {
    const widget = placed()
    await widget.findAll('.tm-faces-tile')[0]!.trigger('click')
    const title = faces.FACES[faces.ORDER[0]!]
    expect(shown(widget)).toStrictEqual([TAGLINE, `${title.sets}${title.package}`])
    expect(widget.find('.tm-stack-layer:not([inert]) a').attributes('href')).toBe(title.listing)
  })

  test.each([
    { key: 'ArrowRight', to: 'numerals' },
    { key: 'ArrowLeft',  to: 'title'    },
    { key: 'End',        to: 'numerals' }
  ] as const)('walks from the text face to the $to face on $key', async ({ key, to }) => {
    const widget = placed()
    await widget.find('.tm-faces-tile[aria-checked=true]').trigger('keydown', { key })
    expect(widget.find('.tm-faces-tile[aria-checked=true]').text()).toContain(faces.FACES[to].family)
    expect(shown(widget)[1]).toContain(faces.FACES[to].sets)
  })

  test('keeps every sample and every face’s facts in stacks, so the page beneath stands still', () => {
    const stacks = placed().findAll('.tm-stack')
    expect(stacks.map(stack => stack.findAll('.tm-stack-layer').length))
      .toStrictEqual([faces.ORDER.length, faces.ORDER.length])
  })
})
