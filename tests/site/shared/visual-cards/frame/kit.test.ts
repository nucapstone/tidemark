import { describe, expect, it } from 'vitest'

import { fit, short, tile } from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'

describe('what a card’s drawings share', () => {
  it.each([
    { locality: null, said: 'Portland', title: 'Portland' },
    { locality: 'Kennebunkport', said: 'Kennebunkport', title: 'Hohonu tide gauge at Kennebunkport Harbor' },
    { locality: null, said: 'Bar Harbor', title: 'NERACOOS water level near Bar Harbor' }
  ])('names $title by $said beside its mark', ({ locality, said, title }) => {
    expect(short({ locality, title })).toBe(said)
  })

  it.each([
    { aspect: 2, end: false, fitted: [0, 25, 100, 50] },
    { aspect: 0.5, end: false, fitted: [25, 0, 50, 100] },
    { aspect: 0.5, end: true, fitted: [50, 0, 50, 100] }
  ])('fits a box of aspect $aspect into a square, against its far side where asked: $end', ({ aspect, end, fitted }) => {
    expect(fit([0, 0, 100, 100], aspect, end)).toStrictEqual(fitted)
  })

  it('sets a tile with any further attributes it is given', () => {
    expect(tile([0, 0, 10, 10], 'white', 'black', 4, { 'stroke-width': 1.8 })).toContain('stroke-width="1.8"')
  })
})
