import { describe, expect, it } from 'vitest'

import { Level }                   from '../../../../../docs/.vitepress/lib/shared/front/aloft/level.ts'
import { SOUNDINGS }               from '../../../../../docs/.vitepress/lib/shared/front/aloft/terrain.ts'
import type { Named }              from '../../../../../docs/.vitepress/lib/shared/front/cycle/plate.ts'
import { NAMES, NETWORK, flownAt } from '../../../common/front/cycle.ts'
import * as markup                 from '../../../common/harness/markup.ts'

const BOUNDS  = { height: 400, width: 640, y: 0 }
const ADDRESS = { ...NAMES, terrain: 'held-' }

/**
 * The address each element the terrain lays draws from.
 */
const addressed = (names: Named = ADDRESS): (string | undefined)[] =>
  markup.elementsIn(SOUNDINGS.laid(BOUNDS, names)).map(({ node }) => markup.attributeOf(node, 'href'))

describe('how the terrain is laid', () => {
  it('lays the sea, its levels, the land, and the land’s levels, in that order', () => {
    expect(addressed()).toStrictEqual([
      undefined,
      ...SOUNDINGS.sea.map(({ name }) => `#held-${name}`),
      `#${NAMES.shore}`,
      ...SOUNDINGS.land.map(({ name }) => `#held-${name}`)
    ])
  })

  it.each([
    ['a step of the sea', -50, 'tr-terrain-sea-step'],
    ['a step of the land', 150, 'tr-terrain-land-step']
  ])('paints %s by its side', (_, height, paint) => {
    const [used] = markup.elementsIn(new Level(height).used('#'))
    expect(markup.attributeOf(used!.node, 'class')).toBe(paint)
  })

  it('reaches each level in the file the site serves for the terrain, where the drawing holds none', () => {
    expect(addressed(NAMES)[1]).toBe('/terrain/soundings.svg#step-50')
  })
})

describe('the ground a frame lays', () => {
  it('stands the same at every moment of a lap', () => {
    const grounds = [0, 3, 11, NETWORK.length - 1].map(time => flownAt(time).ground(NAMES))
    expect(new Set(grounds).size).toBe(1)
  })

  it('fills all the plate reaches with its sea, so a taller drawing shows water to its edges', () => {
    const { height, width, x, y } = NETWORK.plate.extent
    const [sea]                   = markup.elementsIn(flownAt(0).ground(NAMES))
    expect(['x', 'y', 'width', 'height'].map(named => markup.attributeOf(sea!.node, named)))
      .toStrictEqual([x, y, width, height].map(String))
  })
})
