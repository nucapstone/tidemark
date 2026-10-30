import { describe, expect, it } from 'vitest'

import { LENGTH_ORDER } from '../../../lib/shared/drawing/letters.ts'
import { tone }         from '../../../lib/shared/drawing/paint.ts'
import { TIDE }         from '../../../lib/shared/reel/sum.ts'
import * as markup      from '../../common/harness/markup.ts'
import { framesOf }     from '../../common/reel/frames.ts'

const HELD      = markup.elementsIn(framesOf('tide')[0]!.marks.join(''))
const [h, d, z] = LENGTH_ORDER
/**
 * The group the sum is set in, the last the frame scales to the sum's size.
 */
const SUM       = HELD.findLast(({ node }) =>
  markup.attributeOf(node, 'transform')?.includes(`scale(${TIDE.size})`))!
/**
 * The class each group inside the sum takes first, one group for each letter.
 */
const TONED     = HELD.filter(({ above, node }) => above.includes(SUM.node) && node.tag === 'g')
  .map(({ node }) => markup.classesOf(node)[0])

describe('the sum through a tide', () => {
  it('sets h + d = z over the deck', () => {
    expect(markup.wordsIn(HELD, SUM.node, 'text')).toStrictEqual([h, '+', d, '=', z])
  })

  it('sets each letter in its own length’s tone', () => {
    expect(TONED).toStrictEqual([tone(h), tone(d), tone(z)])
  })
})
