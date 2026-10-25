import { describe, expect, it } from 'vitest'

import { CYCLE_SAID, Network } from '../../../../lib/shared/front/cycle/network.ts'
import { networkCycle }        from '../../../../lib/shared/front/cycle/rest.ts'
import * as markup             from '../../../common/harness/markup.ts'

const NETWORK = new Network()
const DRAWING = networkCycle(NETWORK)

describe('the frame mise draw commits', () => {
  it('draws the whole plate, saying what it shows', () => {
    expect([DRAWING.box, DRAWING.label])
      .toStrictEqual([[0, 0, NETWORK.plate.width, NETWORK.plate.height], CYCLE_SAID])
  })

  it('lays the land and the shore under the halos, the rings, and the dots, in that order', () => {
    const marks = markup.marksIn(DRAWING.marks.join(''))
    expect(['tr-land-wash', 'tr-coast', 'tr-gap', 'tr-pass-ring', 'tr-gauge-anchor', 'tr-gauge-target']
      .every(mark => marks.has(mark))).toBe(true)
    const drawn = DRAWING.marks.join('')
    const order = ['tr-coast', 'tr-gap', 'tr-pass-ring', 'tr-gauge-target'].map(mark => drawn.indexOf(mark))
    expect(order).toStrictEqual(order.toSorted((one, other) => one - other))
  })

  it('settles every ring a cycle lays', () => {
    expect(markup.partsOf(markup.elementsIn(DRAWING.marks.join('')), 'tr-pass-ring'))
      .toHaveLength(NETWORK.ringed.length)
  })
})
