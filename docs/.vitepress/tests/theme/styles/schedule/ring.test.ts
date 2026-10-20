import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

/**
 * The ring map's own sheet, as the build reads it.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'schedule/ring.css')!.css)

describe('the card naming a place in the network view', () => {
  it('stops short of the key’s column on the right of its dot, reading the inset and the marks the key stands at', () => {
    const key  = SHEET.declaredFor('tm-ring', 'tm-ring-key')
    const card = SHEET.declaredFor('tm-ring-whole', 'tm-ring-tag', 'tm-ring-tag-right')
    expect([key.right?.reads, key.bottom?.reads, card['max-width']?.reads])
      .toStrictEqual([['--tm-ring-key-inset'], ['--tm-ring-key-inset'], ['--tm-ring-x', '--tm-ring-key-inset', '--tm-key-mark']])
  })
})
