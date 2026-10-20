import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../common/sheet/sheet.ts'
import { WRITTEN } from '../../common/sheet/written.ts'

const CONTROLS = Sheet.read(WRITTEN.find(sheet => sheet.name === 'controls.css')!.css)

describe('a tile of a key set out in tiles the keyboard’s focus stands on', () => {
  it('rings in the paint of its own marks, and only where the browser shows the focus', () => {
    expect([CONTROLS.rules.flatMap(rule => rule.statesSetting('box-shadow', 'tm-key-tile')),
      CONTROLS.declaredFor('tm-key-tile')['box-shadow']?.reads])
      .toStrictEqual([['focus-visible'], ['--tm-key-hue']])
  })
})
