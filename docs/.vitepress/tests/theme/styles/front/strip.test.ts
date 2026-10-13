import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

const STRIP = Sheet.read(WRITTEN.find(sheet => sheet.name === 'front/strip.css')!.css)

describe('a tile of the strip’s key the keyboard’s focus stands on', () => {
  it('rings in the paint of its own marks, and only where the browser shows the focus', () => {
    expect([STRIP.rules.flatMap(rule => rule.statesSetting('box-shadow', 'tm-key-tile')),
      STRIP.declaredFor('tm-key-tile')['box-shadow']?.reads])
      .toStrictEqual([['focus-visible'], ['--tm-key-hue']])
  })
})
