import { describe, expect, it } from 'vitest'

import { PLAN } from '../../../../lib/shared/gauges/lanes/plan.ts'

const linked = (key: string) => PLAN.links.get(key)!

describe('the line a link draws', () => {
  it.each([
    { d: 'M436 153 C442 153 442 192 448 192', key: 'saved>columns-whole', shape: 'from side to side' },
    { d: 'M330 166 L330 178',                 key: 'saved>refresh',       shape: 'straight down'     },
    { d: 'M548 950 C548 956 330 956 330 962', key: 'whole>returned',      shape: 'from bottom to top' },
    { d: 'M448 489 C330 489 330 489 330 514', key: 'months>accepted',     shape: 'from side to top'  }
  ])('runs $key $shape', ({ d, key }) => {
    expect(linked(key).d).toBe(d)
  })

  it('turns each corner of the gutter it runs down', () => {
    expect(linked('accepted>differs').d).toBe('M224 536L222.5 536Q221 536 221 537.5L221 750.5'
                                            + 'Q221 752 222.5 752L224 752')
  })
})

describe('where a link leaves and enters', () => {
  it('leaves by the bottom edge and enters by the top between two seats in one lane', () => {
    expect(linked('saved>refresh').ends).toStrictEqual([[330, 166], [330, 178]])
  })

  it('shifts each end along the side it meets', () => {
    expect(linked('saved>columns-whole').ends).toStrictEqual([[436, 153], [448, 192]])
  })

  it('leans its color toward the gutter a link runs down, and toward its end where it runs down none', () => {
    expect([linked('accepted>differs').lead, linked('saved>refresh').lead])
      .toStrictEqual([[[224, 536], [221, 536]], [[330, 166], [330, 178]]])
  })
})

describe('the answer a link carries', () => {
  it.each([
    { key: 'saved>refresh', tone: 'yes',   yes: true      },
    { key: 'refresh>small', tone: 'no',    yes: false     },
    { key: 'look>saved',    tone: 'plain', yes: undefined }
  ])('carries $yes down $key, in the tone $tone', ({ key, tone, yes }) => {
    expect([linked(key).yes, linked(key).tone]).toStrictEqual([yes, tone])
  })
})
