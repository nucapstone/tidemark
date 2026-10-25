import { describe, expect, it } from 'vitest'

import { sheetAt } from '../../../common/sheet/written.ts'

/**
 * The install terminal's own sheet, as the build reads it.
 */
const SHEET = sheetAt('install/terminal.css')

describe('Copy in a command line’s margin', () => {
  it('stays rendered while it is clear, so the keyboard’s focus still reaches it, and shows under a pointer or the focus', () => {
    const copy   = SHEET.declaredFor('tm-install-command', 'tm-install-copy')
    const hiding = SHEET.rules.find(rule => rule.names('tm-install-command', 'tm-install-copy'))!
    expect([copy.display, copy.opacity?.amount, hiding.unwanted]).toStrictEqual([undefined, 0, ['hover', 'focus-within']])
  })
})
