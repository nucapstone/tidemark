import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

const CYCLE = Sheet.read(WRITTEN.find(sheet => sheet.name === 'front/cycle.css')!.css)
const LINES = '--tm-cycle-lines'
/**
 * The slots a place's name fills, the title above the card and the name in it,
 * beside the readout and the row that hold them.
 */
const SLOTS = ['tm-cycle-last', 'tm-cycle-name', 'tm-cycle-readout', 'tm-cycle-title']

/**
 * What the side column sets its lines to among `rules`.
 */
const linesIn = (rules: Sheet['rules']): number | undefined => rules
  .filter(rule => rule.names('tm-cycle-side'))
  .flatMap(rule => rule.declared)
  .find(declared => declared.name === LINES)?.amount

describe('the lines a place’s name takes beside the plate', () => {
  it('gives a name two lines at every width, with no query setting another count', () => {
    expect([linesIn(CYCLE.unqueried.rules), CYCLE.media.map(media => linesIn(media.rules)).filter(Boolean)])
      .toStrictEqual([2, []])
  })

  it('sizes the title, the readout, the name, and its row by those lines, so the card holds one height', () => {
    expect(SLOTS.map(slot => [slot, Object.entries(CYCLE.declaredFor(slot))
      .filter(([, declared]) => declared.reads.includes(LINES))
      .map(([name]) => name)])).toStrictEqual([
      ['tm-cycle-last', ['height']],
      ['tm-cycle-name', ['height', '-webkit-line-clamp']],
      ['tm-cycle-readout', ['height']],
      ['tm-cycle-title', ['-webkit-line-clamp']]
    ])
  })

  it('lets no query set a slot’s height or its clamp apart from those lines', () => {
    expect(CYCLE.media.flatMap(media => media.rules)
      .filter(rule => SLOTS.some(slot => rule.names(slot)))
      .flatMap(rule => rule.declared.map(declared => declared.name))).toStrictEqual([])
  })
})

describe('the counts the card sets', () => {
  it.each(['tm-cycle-numeral', 'tm-cycle-figures'])('sets %s in tabular figures', name => {
    expect(CYCLE.declaredFor(name)['font-variant-numeric']?.values).toStrictEqual(['tabular-nums'])
  })
})

describe('the side column', () => {
  it('stands over the fan beneath its words, positioned on a layer of its own', () => {
    const side = CYCLE.declaredFor('tm-cycle-side')
    expect([side.position?.keyword, side['z-index']?.amount]).toStrictEqual(['relative', 1])
  })
})
