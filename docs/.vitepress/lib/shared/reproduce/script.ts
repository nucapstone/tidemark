import type { Tape } from './tty.ts'

/**
 * The colors the setup script writes on one ground, each a 24-bit
 * foreground or background as `docs/public/start` sets it, and the two ends
 * of the tide its strip runs from Toronto to Seacaller.
 */
export interface Inks {
  bed   : string
  chip  : string
  deep  : readonly [number, number, number]
  guide : string
  head  : string
  ink   : string
  quiet : string
  shoal : readonly [number, number, number]
}

/**
 * How the session paces itself, in milliseconds: the wait before the script
 * prints, a spinner's turn, a ledger row, the sweep through the finished
 * strip, and how long each step runs.
 */
export interface Tempo {
  each  : number
  opens : number
  row   : number
  runs  : readonly number[]
  sweep : number
}

/**
 * A step of the session: the label it takes in the strip, the word its
 * chip ends on, its name and detail in the ledger, how long it took, and the
 * commands it shows beneath the strip while it runs.
 */
export interface Phase {
  detail : string
  label  : string
  name   : string
  shows  : readonly string[]
  took   : string
  word   : string
}

/**
 * The columns the session prints for.
 */
export const COLS = 80
/**
 * The setup script's palette on a light and a dark ground, as its `toned`
 * function sets each.
 */
export const PALETTES: Readonly<Record<'dark' | 'light', Inks>> = {
  dark: {
    bed   : '133;133;133',
    chip  : '1;38;2;26;26;26;48;2;120;162;165',
    deep  : [79, 184, 156],
    guide : '1;38;2;26;26;26;48;2;158;151;213',
    head  : '155;171;211',
    ink   : '1;38;2;120;162;165',
    quiet : '165;165;165',
    shoal : [148, 163, 242]
  },
  light: {
    bed   : '107;107;106',
    chip  : '1;38;2;248;248;246;48;2;59;105;108',
    deep  : [45, 120, 119],
    guide : '1;38;2;248;248;246;48;2;90;83;135',
    head  : '55;73;123',
    ink   : '1;38;2;59;105;108',
    quiet : '83;83;83',
    shoal : [66, 86, 160]
  }
}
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
 * The pace a session plays at.
 */
export const TEMPO: Tempo = {
  each  : 100,
  opens : 900,
  row   : 80,
  runs  : [400, 1600, 900, 1400, 2000, 2600, 3200],
  sweep : 40
}
/**
 * The frames the running step's spinner turns through.
 */
export const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'
/**
 * The mise the session installs, and the gh every call to it runs.
 */
export const TOOLS = { gh: 'mise x gh@2.103.3 -- gh', mise: '/Users/you/.local/bin/mise' } as const
/**
 * The six steps a run takes on a Mac before its replay.
 */
export const PHASES: readonly Phase[] = [
  { detail: 'Command Line Tools', label: 'Mac', name: 'Check the Mac', shows: [], took: '0s', word: 'FOUND' },
  {
    detail : 'mise 2026.11.8 in ~/.local/bin',
    label  : 'mise',
    name   : 'Install mise',
    shows  : ["curl -fsSL https://mise.run/zsh '|' sh"],
    took   : '5s',
    word   : 'INSTALLED'
  },
  {
    detail : 'you on github.com',
    label  : 'GitHub',
    name   : 'Log in to GitHub',
    shows  : [
      `${TOOLS.gh} --version`, `${TOOLS.gh} auth status`, `${TOOLS.gh} auth login --git-protocol https --web`
    ],
    took   : '41s',
    word   : 'LOGGED IN'
  },
  {
    detail : 'into ~/tidemark',
    label  : 'Clone',
    name   : 'Clone nucapstone/tidemark',
    shows  : ['git clone https://github.com/nucapstone/tidemark.git /Users/you/tidemark'],
    took   : '4s',
    word   : 'CLONED'
  },
  {
    detail : 'the versions .mise/config.toml pins',
    label  : 'Tools',
    name   : 'Install the tools',
    shows  : [`${TOOLS.mise} trust /Users/you/tidemark`, `${TOOLS.mise} -C /Users/you/tidemark install`],
    took   : '16s',
    word   : 'INSTALLED'
  },
  {
    detail : 'mise test',
    label  : 'Tests',
    name   : 'Run the tests',
    shows  : [`${TOOLS.mise} -C /Users/you/tidemark test`],
    took   : '1m 17s',
    word   : 'PASSED'
  }
]
