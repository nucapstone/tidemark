import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

/**
 * The install terminal's own sheet, as the build reads it.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'install/terminal.css')!.css)

describe('Copy in a command line’s margin', () => {
  it('stays rendered while it is clear, so the keyboard’s focus still reaches it', () => {
    const copy = SHEET.declaredFor('tm-install-command', 'tm-install-copy')
    expect([copy.display, copy.opacity?.amount]).toStrictEqual([undefined, 0])
  })
})
