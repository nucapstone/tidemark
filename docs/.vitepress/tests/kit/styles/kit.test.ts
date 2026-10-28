import { describe, expect, it } from 'vitest'

import { sheetAt } from '../../common/sheet/written.ts'

const KIT = sheetAt('legacy.css')

describe('a tile of a key set out in tiles the keyboard’s focus stands on', () => {
  it('rings in the paint of its own marks, and only where the browser shows the focus', () => {
    expect([KIT.rules.flatMap(rule => rule.statesSetting('border', 'tm-key-tile')),
      KIT.declaredFor('tm-key-tile').border?.reads])
      .toStrictEqual([['focus-visible'], ['--tm-stroke-2', '--tm-key-hue']])
  })
})
