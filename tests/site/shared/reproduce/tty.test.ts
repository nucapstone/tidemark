import { describe, expect, it } from 'vitest'

import { type Brush, Screen, strokesOf } from '../../../../docs/.vitepress/lib/shared/reproduce/tty.ts'

/**
 * The text each row of a screen `cols` wide holds once it reads `text`.
 */
function shown(text: string, cols = 10): string[] {
  const screen = new Screen(cols)
  screen.feed(text)
  return screen.rows.map(cells => cells.map(([glyph]) => glyph).join(''))
}

/**
 * The look the first cell of a screen takes once it reads `text`.
 */
function looked(text: string): Brush {
  const screen = new Screen(10)
  screen.feed(`${text}x`)
  return screen.rows[0]![0]![1]
}

describe('what a screen prints', () => {
  it.each([
    ['text, a carriage return over it, and a line feed', 'abc\rX\r\nd', ['Xbc', 'd']],
    ['text past the edge on the row below', 'abcdefghijkl', ['abcdefghij', 'kl']],
    ['the cursor moved up a row', 'a\r\nb\u001B[1Ac', ['ac', 'b']],
    ['the cursor kept on the top row', 'a\u001B[5Ab', ['ab']],
    ['the cursor moved up one row where the escape names no count', 'a\r\nb\u001B[Ac', ['ac', 'b']],
    ['the cursor moved to the first column where the escape names none', 'abc\u001B[Gz', ['zbc']],
    ['the cursor moved to a column, blanks before it', '\u001B[4Gx', ['   x']],
    ['a row erased from the cursor on', 'abcd\r\u001B[2Gz\u001B[K', ['az']],
    ['a row erased whole, the cursor kept in its column', 'abcd\u001B[2Kz', ['    z']],
    ['an escape it does not read, passed over', '\u001B]0;title', [']0;title']]
  ])('prints %s', (_, text, rows) => {
    expect(shown(text)).toStrictEqual(rows)
  })

  it('hides the cursor and shows it again', () => {
    const screen = new Screen(10)
    screen.feed('\u001B[?25l')
    const hidden = screen.cursor
    screen.feed('\u001B[?25h')
    expect([hidden, screen.cursor]).toStrictEqual([false, true])
  })
})

describe('the look a cell takes', () => {
  it.each([
    ['bold and underlined', '\u001B[1;4m', { bold: true, line: true }],
    ['dim, then neither bold nor dim', '\u001B[2m\u001B[22m', {}],
    ['underlined, then not', '\u001B[4m\u001B[24m', {}],
    ['in a normal color', '\u001B[32m', { fg: 2 }],
    ['in a bright color', '\u001B[92m', { fg: 10 }],
    [
      'in a 24-bit ink on a 24-bit ground',
      '\u001B[38;2;1;2;3;48;2;4;5;6m',
      { bg: 'rgb(4 5 6)', fg: 'rgb(1 2 3)' }
    ],
    ['in the terminal’s own colors again', '\u001B[31;48;2;1;2;3m\u001B[39;49m', {}],
    ['plain after a reset', '\u001B[1;31m\u001B[0m', {}],
    ['plain after an empty reset', '\u001B[1;31m\u001B[m', {}]
  ])('is %s', (_, text, look) => {
    expect(looked(text)).toStrictEqual({ bg: null, bold: false, dim: false, fg: null, line: false, ...look })
  })
})

describe('the runs of a row', () => {
  it('joins the cells of one look and leaves out the blanks past the last glyph', () => {
    const screen = new Screen(20)
    screen.feed('ab\u001B[1mcd\u001B[0m e   ')
    expect(strokesOf(screen.rows[0]!).map(run => [run.text, run.look.bold])).toStrictEqual([
      ['ab', false], ['cd', true], [' e', false]
    ])
  })

  it('keeps a blank on a ground of its own', () => {
    const screen = new Screen(20)
    screen.feed('a\u001B[48;2;1;2;3m  \u001B[0m ')
    expect(strokesOf(screen.rows[0]!).map(run => run.text)).toStrictEqual(['a', '  '])
  })
})
