import type { VNode } from 'vue'

import { COMMAND }                            from '../../../lib/shared/reproduce/session.ts'
import * as pages                             from './pages.tsx'
import { PORTS, type Side, Who, bold, code }  from './parts.tsx'
import type { Preview }                       from './previews.tsx'
import { Seeded }                             from './seed.tsx'
import { SuiteLanes }                         from './suite.tsx'
import { StartSession }                       from './terminal.tsx'

/**
 * The one thing a step asks a reader to do: run its commands, or open its
 * sites.
 */
type Act =
  | { kind: 'open', label: string, sites: readonly Site[] }
  | { kind: 'run', label: string, lang: 'bash' | 'powershell', lines: readonly string[] }

/**
 * One step of the walkthrough, with all it says once open.
 */
export interface Leg {
  act      : Act
  does     : readonly Words[]
  lede     : Words
  n        : number
  preview  : Preview
  summary  : Words
  title    : string
  extra?   : 'costs' | 'platforms'
  only?    : string
}

/**
 * A site a step opens, under its address and its name.
 */
interface Site {
  href : string
  note : string
  port : string
  side : Side
}

/**
 * Words a step sets, plain or marked.
 */
type Words = readonly (string | VNode)[]

/**
 * The walkthrough's steps for the release a reader picked, each built from
 * its tag: the one Windows takes first, then the five every machine runs, each
 * previewing the section that explains it, and each numbered by its place.
 */
export const LEGS: readonly ((tag: string) => Omit<Leg, 'n'>)[] = [
  () => ({
    act     : {
      kind  : 'run',
      label : 'Run in PowerShell as administrator',
      lang  : 'powershell',
      lines : ['wsl --install']
    },
    does    : [
      ['Every command after this one runs from ', bold('Ubuntu'), ', not PowerShell'],
      [
        'The clone stays in the ', bold('Linux home'), ' rather than under ', code('/mnt/c'),
        ', as Microsoft advises'
      ]
    ],
    lede    : [
      'Tidemark runs on ', bold('macOS'), ' and ', bold('Linux'), ', and on Windows in the Linux that ',
      bold('WSL 2'), ' provides, so a Windows machine sets that Linux up first.'
    ],
    only    : 'Windows',
    preview : {
      body   : () => <pages.OnWindows />,
      href   : '/reproduce/clone#on-windows',
      title  : 'On Windows',
      titled : false
    },
    summary : ['WSL 2 gives Windows the Linux every later step runs in.'],
    title   : 'Linux on Windows'
  }),
  () => ({
    act     : {
      kind  : 'run',
      label : 'Run in a terminal',
      lang  : 'bash',
      lines : [COMMAND]
    },
    does    : [
      ['Installs ', code('mise'), ', which installs ', bold('everything else')],
      [bold('Logs in to GitHub'), ' and ', bold('clones'), ' the repository to ', code('~/tidemark')],
      ['Installs each tool at the version ', code('.mise/config.toml'), ' pins']
    ],
    extra   : 'platforms',
    lede    : [
      bold('One line'), ' takes an empty machine to a working clone, the same on ', bold('every platform'),
      '.'
    ],
    preview : {
      body   : () => <StartSession />,
      href   : '/reproduce/clone#the-setup-script',
      title  : 'The Setup Script',
      titled : true
    },
    summary : ['Installs mise, logs in to GitHub, clones, and installs the tools.'],
    title   : 'One Line to Set Up'
  }),
  () => ({
    act     : {
      kind  : 'run',
      label : 'Run in a new terminal',
      lang  : 'bash',
      lines : ['cd ~/tidemark', 'mise test']
    },
    does    : [
      ['Every other task is one ', code('mise run'), ' away'],
      ['A change passes ', bold('the same checks'), ' before it lands']
    ],
    lede    : [
      'Runs the suite against the clone, which proves the ', bold('tools'), ' and the ', bold('package'),
      ' installed as the ', bold('lockfiles'), ' name them.'
    ],
    preview : {
      body   : () => <SuiteLanes />,
      href   : '/reproduce/gates#one-gate-per-change',
      title  : 'Before a Change Lands',
      titled : false
    },
    summary : ['Tests the clone before anything is fetched.'],
    title   : 'Run the Suite'
  }),
  tag => ({
    act     : { kind: 'run', label: 'Run in the clone', lang: 'bash', lines: [`mise replay ${tag}`] },
    does    : [
      [
        bold('Fetches nothing'),
        ', reading only the release’s own tars, so no step needs an Earthdata, USGS, or AVISO+ login'
      ],
      [
        'Compares ', <Who side='rebuild'>the rebuild</Who>, ' with ', <Who side='release'>the release</Who>,
        ' file by file'
      ]
    ],
    extra   : 'costs',
    lede    : [
      'Rebuilds release ', bold(tag), '’s tables and site ', bold('from its own data'), ', then serves ',
      <Who side='release'>the release’s site</Who>, ' and ', <Who side='rebuild'>the rebuild</Who>,
      ' side by side.'
    ],
    preview : {
      body   : ({ widgets }) => <Seeded shelf={widgets.shelf} tag={tag} />,
      href   : '/data/#the-release',
      title  : 'Data',
      titled : false
    },
    summary : [`Rebuilds release ${tag} from its own data.`],
    title   : 'Replay a Release'
  }),
  tag => ({
    act     : {
      kind  : 'open',
      label : 'Open both sites',
      sites : [
        { href: `http://${PORTS.release}`, note: `Release ${tag}`, port: PORTS.release, side: 'release' },
        { href: `http://${PORTS.rebuild}`, note: 'The rebuild', port: PORTS.rebuild, side: 'rebuild' }
      ]
    },
    does    : [['Each file that ', bold('differs'), ' is named beside the visual it feeds']],
    lede    : [
      'Open ', bold('the two sites'), ' the replay serves and read them together, ', bold('page by page'), '.'
    ],
    preview : {
      body   : ({ widgets }) => <pages.Split tag={tag} widget={widgets.residuals} />,
      href   : '/findings/offsets',
      title  : 'Offsets and Spreads',
      titled : true
    },
    summary : [
      'Compare ', <Who side='release'>the release’s site</Who>, ' with ',
      <Who side='rebuild'>the rebuild</Who>, '.'
    ],
    title   : 'Side by Side'
  }),
  () => ({
    act     : {
      kind  : 'open',
      label : 'Open the rebuild’s Sandbox',
      sites : [
        {
          href : `http://${PORTS.rebuild}/reproduce/sandbox/`,
          note : 'The Sandbox',
          port : PORTS.rebuild,
          side : 'rebuild'
        }
      ]
    },
    does    : [
      ['Lift any visual onto ', bold('the glass'), ', where it draws live'],
      ['Read ', bold('the files beneath it'), ', and which ones the replay matched']
    ],
    lede    : [
      <Who side='rebuild'>The rebuild’s</Who>, ' Sandbox holds ', bold('every visual'),
      ' on the site that reads data, and adds ', bold('what the replay found'), ' for each.'
    ],
    preview : {
      body   : ({ widgets }) => <pages.Glass data={['example.json']} tall={0.62} widget={widgets.heights} />,
      href   : '/reproduce/sandbox/',
      title  : 'The Sandbox',
      titled : true
    },
    summary : ['Every visual that reads data, beside each file it reads.'],
    title   : 'Into the Sandbox'
  })
]
