import { describe, expect, it } from 'vitest'

import { measurementChain }   from '../../../../docs/.vitepress/lib/shared/drawing/drawings.ts'
import { LENGTH_ORDER }       from '../../../../docs/.vitepress/lib/shared/drawing/letters.ts'
import { ANCHORED, SURVEYED } from '../../../../docs/.vitepress/lib/shared/network/schemas.ts'
import * as paint             from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import * as schemas           from '../../../../docs/.vitepress/lib/shared/drawing/schemas.ts'
import * as markup            from '../../common/harness/markup.ts'

const { CHAIN } = schemas

const carries = (chain: schemas.Chain, mark: paint.Mark): boolean =>
  measurementChain(chain).marks.join('').includes(`class="${paint.of(mark)}`)

/**
 * Each length the chain draws, beside whether its line is the solid one a
 * measured length takes.
 */
const lengthsOf = (chain: schemas.Chain): Partial<Record<paint.Length, boolean>> => {
  const held = markup.elementsIn(measurementChain(chain).marks.join(''))
  return Object.fromEntries(LENGTH_ORDER.flatMap(letter => {
    const group = markup.partsOf(held, paint.tone(letter))[0]
    const lines = group?.children
      .map(child => 'tag' in child ? markup.attributeOf(child, 'class') : undefined)
    return lines ? [[letter, lines.includes(paint.of('known'))]] : []
  }))
}

describe('the measurement chain', () => {
  it.each([
    { chain: CHAIN,    lengths: { d: true, h: true, z: false }, named: 'at a gauge nobody surveyed' },
    { chain: ANCHORED, lengths: { d: true, h: true, z: true },  named: 'at an anchor'               },
    { chain: SURVEYED, lengths: { z: true },                    named: 'beside a survey'            }
  ])('draws the lengths its record names $named, solid where measured', ({ chain, lengths }) => {
    expect(lengthsOf(chain)).toStrictEqual(lengths)
  })

  it('stacks the gauge’s reading on the water’s height in one column, meeting at the water', () => {
    const marks = measurementChain(ANCHORED).marks.join('')
    expect(marks).toContain(`y2="${ANCHORED.water + schemas.ARROW.overrun}"`)
    expect(marks).toContain(`y1="${ANCHORED.water - schemas.ARROW.overrun}"`)
  })

  it.each([
    { mark: 'craft', named: 'the satellite only where its record puts one overhead' },
    { mark: 'swath', named: 'the swaths only where the satellite flies'            },
    { mark: 'rail',  named: 'a staff only where its record rules a ladder'         }
  ] as const)('carries $named', ({ mark }) => {
    expect([CHAIN, ANCHORED].map(chain => carries(chain, mark))).toStrictEqual([true, false])
  })

  it('draws no pin, no leg, and no offset beside the lengths at an anchor', () => {
    const marks = ['pin', 'leg', 'unknown', 'band'] as const
    expect(marks.map(mark => carries(ANCHORED, mark))).toStrictEqual([false, false, false, false])
  })

  it('centers the survey’s band on the sensor’s height, on the sum’s own line', () => {
    const drawn                 = markup.elementsIn(measurementChain(SURVEYED).marks.join(''))
    const band                  = markup.partsOf(drawn, paint.of('band'))[0]!
    const [x, y, width, height] = markup.placed(band, 'x', 'y', 'width', 'height')
    expect(x! + width! / 2).toBe(SURVEYED.column + SURVEYED.apart)
    expect(y! + height! / 2).toBe(schemas.faceOf(SURVEYED.deck))
  })

  it('carries the line out from the sensor to the sum where the gauge’s own reading is not drawn', () => {
    const [anchored, surveyed] = [ANCHORED, SURVEYED].map(chain => measurementChain(chain).marks.join(''))
    expect(anchored!.match(/tr-witness/gu)).toHaveLength(2)
    expect(surveyed!.match(/tr-witness/gu)).toHaveLength(1)
  })
})
