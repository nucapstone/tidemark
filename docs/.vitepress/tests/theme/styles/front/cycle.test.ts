import { describe, expect, it } from 'vitest'

import { Sheet }            from '../../../common/sheet/sheet.ts'
import { WRITTEN, sheetAt } from '../../../common/sheet/written.ts'

const CYCLE  = sheetAt('front/cycle.css')
const LINES  = '--tm-cycle-lines'
const SHEETS = Sheet.read(WRITTEN.map(sheet => sheet.css).join('\n'))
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
    expect([...CYCLE.media, ...CYCLE.containers].flatMap(query => query.rules)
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

describe('the gauge the keyboard’s focus holds', () => {
  it('stands it on the gauge map’s seat in the gauges’ celadon, grown as a reached pin is', () => {
    const held = SHEETS.declaredFor('tm-cycle-held')
    expect([held['--tm-stand']?.reads, held.transform?.reads,
      SHEETS.declaredFor('tm-cycle-held', 'tm-pin-seat').stroke?.reads])
      .toStrictEqual([['--tm-celadon-shown'], ['--tm-grown'], ['--tm-stand']])
  })
})

describe('the layout the cycle takes from its own width', () => {
  it('stacks the plate over the ruler over the card wherever its box stands narrower than 49rem, on the glass as on the front page', () => {
    expect([CYCLE.declaredFor('tm-cycle')['container-type']?.values, CYCLE.containers
      .filter(rule => rule.sizes.includes('width < 49rem'))
      .flatMap(({ rules }) => rules.flatMap(rule => rule.declared.map(one => `${rule.classes.at(-1)}: ${one.name}`)))
      .toSorted()])
      .toStrictEqual([['inline-size'], ['tm-caps: letter-spacing', 'tm-cycle-foot: order', 'tm-cycle-map: aspect-ratio',
        'tm-cycle-side: grid-column', 'tm-cycle-side: order']])
  })
})
