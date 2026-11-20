import * as script   from './script.ts'
import type { Tape } from './tty.ts'

/**
 * The command a reader types, as the step that runs it names it.
 */
export const COMMAND = 'curl -fsSL https://tidemark.fyi/start | sh'
/**
 * The prompt a Mac's zsh shows.
 */
export const PROMPT = 'you@Mac ~ % '

/**
 * The row curl draws for a download `share` percent done on a terminal
 * `cols` wide: a bar of hashes, one for each step of the download across all
 * but seven columns, and the share against its right end.
 */
const bar = (cols: number, share: number): string =>
  `\r${'#'.repeat(Math.floor((cols - 8) * share / 100)).padEnd(cols - 7)}${share.toFixed(1).padStart(5)}%`

/**
 * The tape of `chunks` with each chunk moved `by` milliseconds later.
 */
const shifted = (by: number, chunks: Tape): Tape => chunks.map(([at, text]) => [by + at, text] as const)

/**
 * What the setup script prints on a Mac with no mise, no gh login, and no
 * clone, in a terminal `cols` columns wide, 80 unless given, run as `COMMAND`:
 * the installer's download of mise and its version, gh's login, git's clone,
 * the setup's summary, and the closing line, each chunk as long after the
 * command as `tempo` sets.
 */
export function startTape(cols = script.COLS, tempo: script.Tempo = script.TEMPO): Tape {
  const login = shifted(tempo.login, script.LOGIN)
  const clone = shifted(login.at(-1)![0] + tempo.trail, script.CLONING)
  const setup = clone.at(-1)![0] + tempo.setup
  return [
    [0, `${PROMPT}${COMMAND}\r\n`],
    [tempo.installing, 'mise: installing mise...\r\n'],
    [tempo.spun, `#=#=#${' '.repeat(cols - 7)}\r`],
    ...tempo.bar.map(([at, share]) => [at, bar(cols, share)] as const),
    [tempo.installed, '\r\nmise: installed successfully to /Users/you/.local/bin/mise\r\n'],
    [tempo.version, script.VERSION],
    ...login,
    ...clone,
    [setup, script.SUMMARY],
    [setup + tempo.closed, `${script.CLOSING}\r\n${PROMPT}`]
  ]
}
