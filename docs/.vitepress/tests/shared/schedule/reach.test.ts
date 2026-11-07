import { describe, expect, it } from 'vitest'

import { OPENING, reachedOf, said } from '../../../lib/shared/schedule/reach.ts'

describe('the place the lattice opens on', () => {
  it('is the target whose one pass number crosses no anchor', () => {
    const reached = reachedOf(OPENING)
    expect([OPENING.title, reached.alone, reached.near]).toStrictEqual(['Machias', true, []])
  })

  it('says what its pass crosses and the anchors one shared pass away', () => {
    expect(said(reachedOf(OPENING))).toBe('Pass 285 crosses no anchor. One shared pass away: Bar Harbor, Cutler Farris and Eastport.')
  })
})
