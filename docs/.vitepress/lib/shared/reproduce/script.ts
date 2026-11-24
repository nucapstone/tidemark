import type { Tape } from './tty.ts'

/**
 * When each part of a run of the setup script lands, in milliseconds, as a
 * run of `docs/public/start` on macOS 27.2 on Apple silicon from an empty
 * home measured them on 2026-11-19:
 *
 * - `bar`: each redraw of curl's bar as it downloads mise, after the command
 *   was typed, beside the share of the download it shows
 * - `closed`: the closing line, after the setup's summary
 * - `installed`, `installing`, `spun`, `version`: the installer's lines and
 *   mise's version, after the command was typed
 * - `login`: the start of gh's login, after the command was typed
 * - `setup`: the summary of `mise install` and `site:install`, after the
 *   clone's last line
 * - `trail`: the clone's first line, after the login's last
 */
export interface Tempo {
  bar        : readonly (readonly [number, number])[]
  closed     : number
  installed  : number
  installing : number
  login      : number
  setup      : number
  spun       : number
  trail      : number
  version    : number
}

/**
 * What git prints as it clones the repository from GitHub, each line at the
 * milliseconds after its first, as a clone on the same machine that day
 * measured it.
 */
export const CLONING: Tape = [
  [0, 'Cloning into \'/Users/you/tidemark\'...\r\n'],
  [990, 'remote: Enumerating objects: 17192, done.\r\n'],
  [990, 'remote: Counting objects: 100% (6698/6698), done.\r\n'],
  [3640, 'remote: Compressing objects: 100% (4129/4129), done.\r\n'],
  [5230, 'remote: Total 17192 (delta 3807), reused 2696 (delta 2555), pack-reused 10494 (from 4)\r\n'],
  [5230, 'Receiving objects: 100% (17192/17192), 46.49 MiB | 29.12 MiB/s, done.\r\n'],
  [5430, 'Resolving deltas: 100% (8891/8891), done.\r\n']
]
/**
 * The line the setup script ends on, as `docs/public/start` echoes it.
 */
export const CLOSING = 'Set up ~/tidemark and mise. Next, in a new terminal: cd ~/tidemark && mise test'
/**
 * The columns the session prints for.
 */
export const COLS = 80
/**
 * What gh prints as it logs in, each chunk at the milliseconds after the
 * login began, its one-time code a stand-in.
 */
export const LOGIN: Tape = [
  [0, '\u001B[0;33m!\u001B[0m Did you know that expiring tokens can be requested with '
    + '\u001B[0;1;39m--expiring\u001B[0m? Read more at https://gh.io/gh-expiring-tokens\r\n'],
  [600, '\u001B[0G\u001B[2K\u001B[0;1;92m? \u001B[0m\u001B[0;1mAuthenticate Git with your GitHub '
    + 'credentials? '
    + '\u001B[0m\u001B[0;39m(Y/n) \u001B[0m'],
  [2000, '\r\u001B[2K\u001B[0;1;92m? \u001B[0m\u001B[0;1mAuthenticate Git with your GitHub credentials? '
    + '\u001B[0m\u001B[0;36mYes\u001B[0m\r\n'],
  [2500, '\r\n\u001B[0;33m!\u001B[0m First copy your one-time code: \u001B[0;1;39m7C2E-94DA\u001B[0m\r\n'],
  [2600, 'Press Enter to open https://github.com/login/device in your browser... '],
  [5200, '\r\n\u001B[0;32m✓\u001B[0m Authentication complete.\r\n'],
  [5500, '\u001B[0;2;39m-\u001B[0m gh config set -h github.com git_protocol https\r\n'],
  [5700, '\u001B[0;32m✓\u001B[0m Configured git protocol\r\n'],
  [6000, '\u001B[0;32m✓\u001B[0m Logged in as \u001B[0;1;39myou\u001B[0m\r\n']
]
/**
 * The summary `mise run --output summary setup` prints once the setup passes.
 */
export const SUMMARY = '\u001B[36m[setup:install]\u001B[0m \u001B[32mpassed\u001B[0m\r\n'
                     + '\u001B[2mFinished in 5.94s\u001B[0m\r\n'
/**
 * The pace a run plays at, as `Tempo` sets out.
 */
export const TEMPO: Tempo = {
  bar        : [
    [360, 1.8], [460, 7.8], [560, 17.1], [750, 22.4], [840, 35.8], [950, 49.6], [1050, 65.1], [1180, 84.5],
    [1280, 91.3], [1330, 100]
  ],
  closed     : 50,
  installed  : 1670,
  installing : 110,
  login      : 5520,
  setup      : 6330,
  spun       : 250,
  trail      : 60,
  version    : 2620
}
/**
 * What `mise --version` prints on a terminal: its banner, its version, and a
 * hint.
 */
export const VERSION = [
  '\u001B[31m              _                                        __              ',
  '   ____ ___  (_)_______        ___  ____        ____  / /___ _________',
  '  / __ `__ \\/ / ___/ _ \\______/ _ \\/ __ \\______/ __ \\/ / __ `/ ___/ _ \\',
  ' / / / / / / (__  )  __/_____/  __/ / / /_____/ /_/ / / /_/ / /__/  __/',
  '/_/ /_/ /_/_/____/\\___/      \\___/_/ /_/     / .___/_/\\__,_/\\___/\\___/',
  '                                            /_/\u001B[0m                 by @jdx',
  '2026.11.10 macos-arm64 (2026-11-18)',
  '\u001B[2mmise\u001B[0m \u001B[33m\u001B[2mhint\u001B[0m keep mise updated automatically with '
    + '\u001B[1mmise settings self_update.auto=true\u001B[0m',
  ''
].join('\r\n')
