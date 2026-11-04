import { geoArea }              from 'd3-geo'
import { describe, expect, it } from 'vitest'

import { GROUNDS, TERRAINS } from '../../../lib/shared/front/aloft/terrain.ts'
import * as terrain          from '../../../lib/shared/reel/terrain.ts'
import { NETWORK }           from '../../common/front/cycle.ts'
import * as markup           from '../../common/harness/markup.ts'

describe('a level of the grid', () => {
  it.each(TERRAINS.flatMap(({ levels }) => levels.filter(({ kind }) => kind === 'step')))(
    'encloses only its own patch of the sphere at $name', level => {
      expect(geoArea(terrain.shapeOf(level))).toBeLessThan(0.01)
    }
  )

  it.each(TERRAINS.flatMap(({ levels }) => levels))(
    'holds the grid’s own lines or rings at $name', level => {
      expect(NETWORK.plate.traced(terrain.shapeOf(level), 3).length).toBeGreaterThan(0)
    }
  )
})

describe('the terrain traced onto the plate', () => {
  it.each(TERRAINS)('names one path for each level of $name, each filling by its own rings', ground => {
    const held = markup.elementsIn(terrain.traced(ground, NETWORK.plate, 'at-'))
    const read = held.map(({ node }) => ['id', 'fill-rule', 'vector-effect'].map(named =>
      markup.attributeOf(node, named)))
    expect(read).toStrictEqual(ground.levels.map(({ name }) =>
      [`at-${name}`, 'evenodd', 'non-scaling-stroke']))
  })

  it('traces nothing where a take shows no terrain', () => {
    expect(terrain.traced(undefined, NETWORK.plate, 'at-')).toBe('')
  })

  it('serves the same paths from a file of their own, each under its level’s name', () => {
    const file         = terrain.served(GROUNDS, NETWORK.plate)
    const [root, path] = markup.elementsIn(file)
    const [traced]     = markup.elementsIn(terrain.traced(GROUNDS, NETWORK.plate, ''))
    expect([root!.node.tag, markup.attributeOf(root!.node, 'xmlns'), markup.attributeOf(path!.node, 'id'),
      markup.attributeOf(path!.node, 'd')])
      .toStrictEqual(['svg', 'http://www.w3.org/2000/svg', 'step-100', markup.attributeOf(traced!.node, 'd')])
  })
})
