import fs from 'node:fs'

import { parse }                from 'smol-toml'
import { describe, expect, it } from 'vitest'

import { CLOSING, COLS }              from '../../../../docs/.vitepress/lib/shared/reproduce/script.ts'
import { COMMAND, PROMPT, startTape } from '../../../../docs/.vitepress/lib/shared/reproduce/session.ts'
import { type Tape, Screen }          from '../../../../docs/.vitepress/lib/shared/reproduce/tty.ts'
import { repoRoot }                   from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

/**
 * The text of each row a terminal `cols` wide shows once it reads every
 * chunk of `tape`, its trailing blanks left out.
 */
const texts = (tape: Tape, cols = COLS): string[] =>
  Screen.of(tape, cols).rows.map(cells => cells.map(([glyph]) => glyph).join('').trimEnd())

describe('the session the setup script prints', () => {
  it('opens on the command the reader types', () => {
    expect(texts(startTape())[0]).toBe(`${PROMPT}${COMMAND}`)
  })

  it('ends on the closing line and a prompt', () => {
    expect(texts(startTape()).slice(-2)).toStrictEqual([CLOSING, PROMPT.trimEnd()])
  })

  it('prints the version mise reports, gh’s login, the clone, and the setup in the order they ran', () => {
    const rows   = texts(startTape())
    const config = parse(fs.readFileSync(`${repoRoot(import.meta.url)}/.mise/config.toml`, 'utf8'))
    const lines  = [
      'mise: installed successfully', `${String(config.min_version)} macos-arm64`, 'Logged in as you', 'Cloning into',
      'Resolving deltas: 100%', '[setup:install] passed'
    ]
    const found = lines.map(line => rows.findIndex(row => row.includes(line)))
    expect(found).not.toContain(-1)
    expect(found).toStrictEqual(found.toSorted((one, other) => one - other))
  })

  it.each([80, 64])('draws curl’s finished bar one column short of a terminal %i wide', cols => {
    const bar = texts(startTape(cols), cols).find(row => row.endsWith('100.0%'))!
    expect([bar.length, bar.replaceAll(/[^#]/gu, '').length]).toStrictEqual([cols - 1, cols - 8])
  })

  it('lands each chunk no earlier than the one before it', () => {
    const times = startTape().map(([at]) => at)
    expect(times).toStrictEqual(times.toSorted((one, other) => one - other))
  })
})
