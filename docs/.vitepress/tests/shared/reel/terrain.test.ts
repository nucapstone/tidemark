import { geoArea }              from 'd3-geo'
import { describe, expect, it } from 'vitest'

import { SOUNDINGS } from '../../../lib/shared/front/aloft/terrain.ts'
import * as terrain  from '../../../lib/shared/reel/terrain.ts'
import { NETWORK }   from '../../common/front/cycle.ts'
import * as markup   from '../../common/harness/markup.ts'

describe('a level of the grid', () => {
  it.each(SOUNDINGS.levels)('encloses only its own patch of the sphere at $name', level => {
    expect(geoArea(terrain.shapeOf(level))).toBeLessThan(0.01)
  })

  it.each(SOUNDINGS.levels)('holds the grid’s own rings at $name', level => {
    expect(terrain.ringsOf(level).length).toBeGreaterThan(0)
    expect(NETWORK.plate.traced(terrain.shapeOf(level), 3).length).toBeGreaterThan(0)
  })
})

describe('the terrain traced onto the plate', () => {
  it('names one path for each level, each filling by its own rings', () => {
    const held = markup.elementsIn(terrain.traced(SOUNDINGS, NETWORK.plate, 'at-'))
    const read = held.map(({ node }) => ['id', 'fill-rule', 'vector-effect'].map(named =>
      markup.attributeOf(node, named)))
    expect(read).toStrictEqual(SOUNDINGS.levels.map(({ name }) =>
      [`at-${name}`, 'evenodd', 'non-scaling-stroke']))
  })

  it('serves the same paths from a file of their own, each under its level’s name', () => {
    const file         = terrain.served(SOUNDINGS, NETWORK.plate)
    const [root, path] = markup.elementsIn(file)
    const [traced]     = markup.elementsIn(terrain.traced(SOUNDINGS, NETWORK.plate, ''))
    expect([root!.node.tag, markup.attributeOf(root!.node, 'xmlns'), markup.attributeOf(path!.node, 'id'),
      markup.attributeOf(path!.node, 'd')])
      .toStrictEqual(['svg', 'http://www.w3.org/2000/svg', 'step-50', markup.attributeOf(traced!.node, 'd')])
  })

  it('writes the levels as the file the site serves', async () => {
    await expect(terrain.served(SOUNDINGS, NETWORK.plate))
      .toMatchFileSnapshot(`../../../../public${SOUNDINGS.file}`)
  })
})
