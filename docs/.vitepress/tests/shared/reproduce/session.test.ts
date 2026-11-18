import { execFileSync } from 'node:child_process'
import fs               from 'node:fs'

import { describe, expect, it } from 'vitest'

import { COLS, type Inks, PALETTES, PHASES } from '../../../lib/shared/reproduce/script.ts'
import { Session }                           from '../../../lib/shared/reproduce/session.ts'
import { type Tape, Screen }                 from '../../../lib/shared/reproduce/tty.ts'
import { publicDir }                         from '../../../lib/shared/site/paths.ts'

/**
 * The screen a terminal `COLS` wide shows once it reads every chunk of
 * `tape`.
 */
const played = (tape: Tape): Screen => Screen.of(tape, COLS)

/**
 * The text of each row `screen` shows, its trailing blanks left out.
 */
const texts = (screen: Screen): string[] =>
  screen.rows.map(cells => cells.map(([glyph]) => glyph).join('').trimEnd())

/**
 * Each row the session for a terminal `cols` wide sets, read off a screen
 * twice as wide, which wraps none, so a row set too wide shows at its full
 * length. The rows holding an address, the command typed and gh's own lines,
 * are left out, since a terminal wraps those.
 */
const drawn = (cols: number): string[] =>
  texts(Screen.of(new Session('light', '1.3.0', cols).tape(), COLS * 2)).filter(row => !row.includes('https://'))

/**
 * Each color of the tide the setup script works out for `inks` on a terminal
 * `COLS` wide, as `/bin/sh` prints it running the script's own lines for the
 * red, green, and blue of each cell.
 */
function stepped(inks: Inks): string[] {
  const script = fs.readFileSync(`${publicDir(import.meta.url)}/start`, 'utf8')
  const lines  = script.match(/^ *red=.*\n *green=.*\n *blue=.*$/mu)![0].replaceAll('\n', ';')
  const total  = Math.floor((COLS - 7) / 7) * 7
  const loop   = `total=${total} cell=0; while [ "$cell" -lt "$total" ]; do ${lines}; `
               + 'echo "$red;$green;$blue"; cell=$((cell + 1)); done'
  const ends   = [...inks.shoal, ...inks.deep].map(String)
  return execFileSync('/bin/sh', ['-c', loop, 'sh', ...ends], { encoding: 'utf8' })
    .trimEnd()
    .split('\n')
}

describe('the session the setup script prints', () => {
  it.each(['dark', 'light'] as const)(
    'closes on the verdict for the release it replays, in the %s scheme',
    scheme => {
      const rows = texts(played(new Session(scheme, '1.3.0').tape()))
      expect(rows.slice(-2)).toStrictEqual(['Replay of 1.3.0 passed', 'you@Mac ~ %'])
    }
  )

  it('opens on the command the reader types, naming the release', () => {
    expect(texts(played(new Session('light', '1.3.0').tape()))[0])
      .toBe('you@Mac ~ % curl -fsSL https://tidemark.fyi/start | sh -s -- --replay 1.3.0')
  })

  it('sets a ledger row for each step the script runs and its replay, each in the order it ran', () => {
    const rows  = texts(played(new Session('light', '1.3.0').tape()))
    const names = [...PHASES.map(step => step.name), 'Replay 1.3.0']
    const named = names.map(name => rows.findIndex(row => row.includes(name)))
    expect(named).toStrictEqual(named.toSorted((one, other) => one - other))
    expect(named).not.toContain(-1)
  })

  it('prints the command the reader runs next to serve the release beside its rebuild', () => {
    expect(texts(played(new Session('dark', '2.0.0').tape())))
      .toContain('              mise -C ~/tidemark replay 2.0.0')
  })

  it('wraps a row too long for the terminal onto the ledger’s indent', () => {
    const tag = '1.3.0-rc.1+build.20261116.0123456789abcdef'
    expect(texts(played(new Session('light', tag).tape()))).toContain(`              ${tag}`)
  })

  it.each([80, 64])('sets its strip and every row it draws inside a terminal %i columns wide', cols => {
    const rows  = drawn(cols)
    const strip = rows.findLast(row => row.includes('▄'))!
    expect([strip.length, rows.every(row => row.length <= cols)])
      .toStrictEqual([(Math.floor((cols - 7) / 7) + 1) * 7, true])
  })

  it('shows the cursor again once the script ends', () => {
    expect(played(new Session('light', '1.3.0').tape()).cursor).toBe(true)
  })

  it.each([['dark', 'light'], ['light', 'dark']] as const)('prints in the %s ink alone', (scheme, other) => {
    const tape = new Session(scheme, '1.3.0').tape()
    const inks = [scheme, other].map(named => tape.some(([, text]) => text.includes(PALETTES[named].head)))
    expect(inks).toStrictEqual([true, false])
  })

})

describe('the tape the session plays', () => {
  it('lands each chunk no earlier than the one before it', () => {
    const times = new Session('light', '1.3.0').tape().map(([at]) => at)
    expect(times).toStrictEqual(times.toSorted((one, other) => one - other))
  })

  it('leaves the spinner out where the drawings hold, ending on the screen the full session ends on', () => {
    const session = new Session('light', '1.3.0')
    const [still, moving] = [session.tape(true), session.tape()]
    expect(still.length).toBeLessThan(moving.length / 4)
    expect(texts(played(still))).toStrictEqual(texts(played(moving)))
  })

  it.each(['dark', 'light'] as const)(
    'draws the finished strip cell by cell in the colors of the tide the script works out, in the %s scheme',
    scheme => {
      const session = new Session(scheme, '1.3.0')
      const strip   = played(session.tape(true)).rows.findLast(cells => cells.some(([glyph]) => glyph === '▄'))!
      expect(strip.filter(([glyph]) => glyph === '▄').map(([, { fg }]) => fg))
        .toStrictEqual(stepped(session.ink).map(rgb => `rgb(${rgb.replaceAll(';', ' ')})`))
    }
  )

  it('shows each step’s commands beneath the strip while it runs', () => {
    const session = new Session('light', '1.3.0')
    const printed = session.tape().map(([, text]) => text).join('')
    expect(session.steps.flatMap(step => step.shows).filter(show => !printed.includes(`$ ${show}`)))
      .toStrictEqual([])
  })

  it('takes the same tape each time it plays', () => {
    const session = new Session('dark', '1.3.0')
    expect(session.tape()).toStrictEqual(session.tape())
  })
})
