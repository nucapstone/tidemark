// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'

import { Resvg }                from '@resvg/resvg-js'
import { mount }                from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import logo from '../../../../../assets/logo.svg?raw'

import { drawnIn }         from '../../../../lib/shared/drawing/svg.ts'
import { MARKS, Wordmark } from '../../../../theme/components/layout/marks.ts'
import { test }            from '../../../common/harness/mounting.ts'
import { Sheet }           from '../../../common/sheet/sheet.ts'

// The pixels a browser's own root size sets a rem to, in which the bar's logo height is written.
const REM    = 16
const TOKENS = readFileSync(`${import.meta.dirname}/../../../../theme/styles/layout/tokens.css`, 'utf8')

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

describe('the wordmark heading the front page', () => {
  test('sets the title under the name a screen reader hears, from the title’s own file', () => {
    const title = mount(Wordmark).get('img')
    expect([title.attributes('alt'), title.attributes('src')]).toStrictEqual(['tidemark', MARKS.wordmark])
  })

  test('perches the bat above the title, hidden from a screen reader and shown only through October', () => {
    const bat = mount(Wordmark).get('span')
    expect(bat.classes()).toEqual(expect.arrayContaining(['hidden', 'october:block']))
    expect(bat.get('svg').attributes('aria-hidden')).toBe('true')
  })
})
