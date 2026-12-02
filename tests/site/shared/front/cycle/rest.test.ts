import { describe, expect, it } from 'vitest'

import { SOUNDINGS }           from '../../../../../docs/.vitepress/lib/shared/front/aloft/terrain.ts'
import { CYCLE_SAID, Network } from '../../../../../docs/.vitepress/lib/shared/front/cycle/network.ts'
import { networkCycle }        from '../../../../../docs/.vitepress/lib/shared/front/cycle/rest.ts'
import * as markup             from '../../../common/harness/markup.ts'

const NETWORK = new Network()
const HOLDING = networkCycle(NETWORK).marks.join('')

describe('the frame mise draw commits', () => {
  it('draws the whole plate, saying what it shows', () => {
    const { box, label } = networkCycle(NETWORK)
    expect([box, label]).toStrictEqual([[0, 0, NETWORK.plate.width, NETWORK.plate.height], CYCLE_SAID])
  })

  it('lays the ground and the shore under the halos, the rings, and the dots, in that order', () => {
    const laid  = ['tr-terrain-sea', 'tr-coast', 'tr-gap', 'tr-pass-ring', 'tr-gauge-target']
    const marks = markup.marksIn(HOLDING)
    const order = laid.map(mark => HOLDING.indexOf(mark))
    expect([...laid, 'tr-terrain-land', 'tr-gauge-anchor'].filter(mark => !marks.has(mark))).toStrictEqual([])
    expect(order).toStrictEqual(order.toSorted((one, other) => one - other))
  })

  it('settles every ring a cycle lays', () => {
    expect(markup.partsOf(markup.elementsIn(HOLDING), 'tr-pass-ring')).toHaveLength(NETWORK.ringed.length)
  })
})

describe('the terrain’s levels', () => {
  it('holds them in the committed file, which a browser reads with no other file to reach', () => {
    const elements = markup.elementsIn(HOLDING)
    const ids      = SOUNDINGS.levels.map(({ name }) => `tr-cycle-level-${name}`)
    expect({
      held : elements
        .map(({ node }) => String(markup.attributeOf(node, 'id')))
        .filter(id => id.startsWith('tr-cycle-level-')),
      reached : elements
        .filter(({ node }) => String(markup.attributeOf(node, 'class')).endsWith('-step'))
        .map(({ node }) => markup.attributeOf(node, 'href'))
    }).toStrictEqual({ held: ids, reached: ids.map(id => `#${id}`) })
  })
})
