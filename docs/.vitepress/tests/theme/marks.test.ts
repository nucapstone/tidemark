import { readFileSync } from 'node:fs'

import { Resvg }                from '@resvg/resvg-js'
import { describe, expect, it } from 'vitest'

import logo from '../../../assets/logo.svg?raw'

import { drawnIn } from '../../lib/shared/svg.ts'
import { Sheet }   from '../common/sheet/sheet.ts'

// The pixels a browser's own root size sets a rem to, in which the bar's logo height is written.
const REM    = 16
const TOKENS = readFileSync(new URL('../../theme/styles/tokens.css', import.meta.url), 'utf8')

describe('the monogram the navigation bar sets', () => {
  it('stands 18.7 pixels tall, its ink in the middle of the logo height the bar sets', () => {
    const [height = '']                 = Sheet.read(TOKENS).declaredFor()['--vp-nav-logo-height']!.values
    const { across, down }              = drawnIn(logo)
    const scale                         = Number(height.replace(/rem$/u, '')) * REM / down
    const { height: tall, width, x, y } = new Resvg(logo).getBBox()!
    expect([tall, x + width / 2, y + tall / 2].map(length => length * scale)).toStrictEqual([
      expect.closeTo(18.7, 1),
      expect.closeTo(across * scale / 2, 0),
      expect.closeTo(down * scale / 2, 0)
    ])
  })
})
