import { describe, expect, it } from 'vitest'

import { Lettering } from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/lettering.ts'
import { KIT }       from '../../../common/preview/preview.ts'

const LETTERS = new Lettering(KIT.faces)

/**
 * Every x a path's data moves or draws to.
 */
const xs = (markup: string): number[] => [...markup.matchAll(/[MLQC]([-\d. ]+)/gu)]
  .flatMap(([, values]) => values!.trim().split(' ').map(Number).filter((_, k) => k % 2 === 0))

describe('the words a card sets', () => {
  it.each([
    { anchor: 'start', edge: (found: number[]) => Math.min(...found), expected: 300 },
    { anchor: 'middle', edge: (found: number[]) => (Math.min(...found) + Math.max(...found)) / 2, expected: 300 },
    { anchor: 'end', edge: (found: number[]) => Math.max(...found), expected: 300 }
  ] as const)('anchors a run at its $anchor', ({ anchor, edge, expected }) => {
    expect(edge(xs(LETTERS.words('Tidemark', [300, 100], { anchor, fill: '#000', size: 40 })))).toBeCloseTo(expected, -1)
  })

  it('draws each run as one path in its color, no text a renderer would set in a face of its own', () => {
    expect(LETTERS.words('Tidemark', [0, 0], { fill: '#123456', size: 20 })).toMatch(/^<path d="[^"]+" fill="#123456"\/>$/u)
  })

  it('sets small capitals as the words in capitals in the numerals’ face', () => {
    expect(LETTERS.caps('days', [0, 0], '#000', { size: 13 }))
      .toBe(LETTERS.words('DAYS', [0, 0], { face: 'numerals', fill: '#000', size: 13, spacing: 0.1 }))
  })

  it('strikes a run a touch heavier in its own color', () => {
    expect(LETTERS.words('Data', [10, 20], { fill: '#000', size: 20, struck: true })).toMatch(/stroke="#000" stroke-width="0.6"\/>$/u)
  })

  it('sets a figure over each line of its caption', () => {
    expect(LETTERS.figure('21', ['passes a cycle', 'each a spoke'], [0, 100], 76, '#fff', '#999').match(/<path /gu))
      .toHaveLength(3)
  })

  it('sets a title as the face sets it', () => {
    expect(LETTERS.setting('The Coverage Map', 'title', { max: 56, min: 34, most: 2, width: 320 }))
      .toStrictEqual(KIT.faces.title.setting('The Coverage Map', { max: 56, min: 34, most: 2, width: 320 }))
  })
})
