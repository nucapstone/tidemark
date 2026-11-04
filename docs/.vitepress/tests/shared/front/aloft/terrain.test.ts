import { describe, expect, it } from 'vitest'

import { PLAYHEADS }  from '../../../../lib/shared/front/aloft/playheads.ts'
import { Level }      from '../../../../lib/shared/front/aloft/level.ts'
import * as terrain   from '../../../../lib/shared/front/aloft/terrain.ts'
import type { Named } from '../../../../lib/shared/front/cycle/plate.ts'
import { LAYOUT, NAMES, NETWORK, flownAt } from '../../../common/front/cycle.ts'
import * as markup    from '../../../common/harness/markup.ts'

const BOUNDS  = { height: 400, width: 640, y: 0 }
const ADDRESS = { ...NAMES, terrain: 'held-' }

/**
 * Each element `terrain` lays, as the address it draws from and the classes it
 * stands under.
 */
const laidOf = (ground: terrain.Terrain, names: Named = ADDRESS): (string | undefined)[][] =>
  markup.elementsIn(ground.laid(BOUNDS, names))
    .map(({ node }) => [markup.attributeOf(node, 'href'), markup.attributeOf(node, 'class')])

describe('how the terrain is laid', () => {
  it.each(terrain.TERRAINS)('lays the sea of $name, its levels, the land, and the land’s levels, in that order',
    ground => {
      const addresses = laidOf(ground).map(([href]) => href)
      expect(addresses).toStrictEqual([
        undefined,
        ...ground.sea.map(({ name }) => `#held-${name}`),
        `#${NAMES.shore}`,
        ...ground.land.map(({ name }) => `#held-${name}`)
      ])
    })

  it.each([
    ['a step of the sea', 'step', -50, 'tm-terrain-step tm-terrain-sea-step'],
    ['a step of the land', 'step', 150, 'tm-terrain-step tm-terrain-land-step'],
    ['a contour of the sea', 'contour', -50, 'tm-terrain-line tm-terrain-sea-line'],
    ['an index contour of the sea', 'contour', -100, 'tm-terrain-line tm-terrain-index tm-terrain-sea-line'],
    ['an index contour of the land', 'contour', 1000, 'tm-terrain-line tm-terrain-index tm-terrain-land-line']
  ] as const)('paints %s by its kind and its side', (_, kind, height, classes) => {
    expect(new Level(kind, height).classes).toBe(classes)
  })

  it('reaches each level in the file the site serves for the terrain, where the drawing holds none', () => {
    const [href] = laidOf(terrain.GROUNDS, NAMES)[1]!
    expect(href).toBe('/terrain/grounds.svg#step-100')
  })
})

describe('the ground a take lays', () => {
  it.each([
    ['soundings', 'tm-terrain tm-terrain-soundings'],
    ['contoured', 'tm-terrain tm-terrain-contoured'],
    ['grounds', 'tm-terrain tm-terrain-grounds'],
    ['base', '']
  ] as const)('stands the %s take’s plate under its own scope', (name, scope) => {
    expect(flownAt(0, PLAYHEADS[name]).scope).toBe(scope)
  })

  it.each([
    ['the base take', PLAYHEADS.base],
    ['the bar', undefined]
  ])('leaves the plate as it stands beneath %s', (_, playhead) => {
    expect(flownAt(0, playhead).ground(NAMES)).toBe('')
  })

  it('stands the frame beneath the bar under no scope', () => {
    expect(flownAt(0).scope).toBe('')
  })

  it('stands the same at every moment of a lap', () => {
    const grounds = [0, 3, 11, NETWORK.length - 1].map(time =>
      flownAt(time, PLAYHEADS.soundings).ground(NAMES))
    expect(new Set(grounds).size).toBe(1)
  })

  it('fills the part of the plate a drawing shows with its sea', () => {
    const { height, top } = LAYOUT.shown
    const [sea]           = markup.elementsIn(flownAt(0, PLAYHEADS.contoured).ground(NAMES))
    expect(['y', 'width', 'height'].map(named => markup.attributeOf(sea!.node, named)))
      .toStrictEqual([top, NETWORK.plate.width, height].map(String))
  })
})
