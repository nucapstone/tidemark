import type { PaletteName }            from '../identity/palette.ts'
import { type Subcommand, SUBCOMMANDS } from './commands.ts'

/**
 * A subcommand a reader reaches for at any time rather than at one of the
 * panel's tabs, under the words the panel's menu names it by.
 */
interface Errand {
  name       : string
  subcommand : string
}

/**
 * A blank in a sentence, standing for the option `blank` names, where `labels`
 * spells a value as the sentence reads it wherever the line spells it
 * otherwise.
 */
interface Blank {
  blank   : string
  labels? : Readonly<Record<string, string>>
}

/**
 * The words that open a subcommand's sentence, set in its tab's color.
 */
interface Lead { lead: string }

/**
 * A list a reader names words from, the gauges, the steps, or the studies,
 * where `noun` names one of them, `nouns` several, and `empty` says what the
 * sentence reads while none is named.
 */
interface List {
  empty : string
  noun  : string
  nouns : string
}

/**
 * A number a reader picks from a menu, meaning the values it offers, what a
 * row shows for each, and what the foot beneath the rows says of it.
 */
interface Scale {
  says   : (value: number) => string
  shown  : (value: number) => string
  values : readonly number[]
}

/**
 * One tab of the panel, a subcommand between a fresh clone and a computed
 * run, painted in `hue`.
 */
interface Tab {
  hue        : PaletteName
  subcommand : string
}

/**
 * The words the flag `flag` picks between, `on` while it is set and `off`
 * otherwise, which a reader turns there where `turns` is true.
 */
interface Switch {
  flag  : string
  off   : string
  on    : string
  turns : boolean
}

export type Piece = Blank | Lead | Switch | string

/**
 * The subcommands a reader runs whenever they need one, in the order the menu
 * lists them.
 */
export const ANYTIME: readonly Errand[] = [
  { name: 'See what was kept', subcommand: 'tidemark cache' },
  { name: 'Rebuild the catalog', subcommand: 'tidemark catalog' },
  { name: 'Empty the data', subcommand: 'tidemark clean' },
  { name: 'Rebuild the comparison', subcommand: 'tidemark compare' },
  { name: 'Cite a study', subcommand: 'tidemark cite' },
  { name: 'Count the downloads', subcommand: 'tidemark downloads' },
  { name: 'Fetch the coastline', subcommand: 'tidemark fetch coast' },
  { name: 'Fetch the geoid', subcommand: 'tidemark fetch geoid' },
  { name: 'Fetch the GNSS rates', subcommand: 'tidemark fetch gnss' },
  { name: 'Fetch the tides', subcommand: 'tidemark fetch tides' },
  { name: 'Log in to AVISO+', subcommand: 'tidemark login aviso' },
  { name: 'Log in to USGS', subcommand: 'tidemark login usgs' },
  { name: 'Rebuild the departures', subcommand: 'tidemark measure' },
  { name: 'Pack the data', subcommand: 'tidemark pack' },
  { name: 'Play a talk', subcommand: 'tidemark present' },
  { name: 'Rebuild the schedule', subcommand: 'tidemark schedule' },
  { name: 'Write the sweep’s tables', subcommand: 'tidemark tune' }
]
export const ANYTIME_HUE: PaletteName = 'cashmere'
/**
 * What the sentence names while a reader has named nothing from each list, and
 * what one entry of it is called.
 */
export const LISTS: Readonly<Record<string, List>> = {
  KEYS     : { empty: 'a study', noun: 'study', nouns: 'studies' },
  GAUGES   : { empty: 'every gauge the station catalog lists', noun: 'gauge', nouns: 'gauges' },
  LEVELS   : { empty: 'Level 2', noun: 'level', nouns: 'levels' },
  NAME     : { empty: 'a talk', noun: 'talk', nouns: 'talks' },
  STEPS    : { empty: 'every step', noun: 'step', nouns: 'steps' }
}
/**
 * Each level `tidemark fetch swot` keeps, under the word the command takes,
 * beside the name a reader knows it by and the archive that serves it.
 */
export const LEVELS: Readonly<Record<string, { name: string, says: string }>> = {
  l2: { name: 'Level 2', says: 'PO.DAAC’s Level 2 passes, through the Earthdata login.' },
  l3: { name: 'Level 3', says: 'AVISO’s Level 3 Unsmoothed passes, through the AVISO+ login.' }
}
/**
 * The values a number's menu offers, each within what the option accepts and
 * together holding its default where it takes one, beside how each reads.
 */
export const PRESETS: Readonly<Record<string, Scale>> = {
  '--radius-m': {
    says   : meters => `Every SWOT sample within ${kilometers(meters)} of each gauge.`,
    shown  : kilometers,
    values : [1000, 2000, 5000, 10_000, 20_000, 50_000]
  },
  '--threads': {
    says   : count => `${count} requests in flight at once.`,
    shown  : String,
    values : [4, 8, 16, 32, 64, 128, 256]
  }
}
/**
 * The panel's tabs from a fresh clone to a computed run, in the order
 * `reproduce/clone.md` takes them, each in the color its data wears across the
 * site.
 */
export const TABS: readonly Tab[] = [
  { hue: 'seacaller', subcommand: 'tidemark login earthdata' },
  { hue: 'celadon', subcommand: 'tidemark fetch gauges' },
  { hue: 'apricot', subcommand: 'tidemark fetch swot' },
  { hue: 'ube', subcommand: 'tidemark run' }
]
/**
 * Each subcommand the panel offers, at a tab or among the errands, as one
 * sentence a reader completes, each blank standing for an option the sentence
 * sets.
 */
export const SENTENCES: Readonly<Record<string, readonly Piece[]>> = {
  'tidemark cite': [{ lead: 'Print the footnote' }, ' citing ', { blank: 'KEYS' }, '.'],

  'tidemark cache': [
    { flag: '--check', off: 'Name the file holding', on: 'Check', turns: true }, ' ',
    { lead: 'each step’s kept result' },
    {
      flag  : '--check',
      off   : ', beside whether the most recent run computed it',
      on    : ' against a run computing it again, leaving the cache as it stands',
      turns : false
    },
    '.'
  ],
  'tidemark catalog': [
    { flag: '--check', off: 'Rebuild', on: 'Check', turns: true }, ' ', { lead: 'the station catalog' },
    { flag: '--check', off: ' from', on: ' against', turns: false },
    ' the services that publish the gauge metadata',
    { flag: '--check', off: '', on: ', writing nothing', turns: false }, '.'
  ],
  'tidemark clean': [
    { lead: 'Empty `data/`' }, ' of everything but the stakeholder’s files and the record of each run.'
  ],
  'tidemark compare': [
    { flag: '--check', off: 'Rebuild', on: 'Check', turns: true }, ' ', { lead: 'the comparison with the gauges' },
    { flag: '--check', off: ' from', on: ' against', turns: false }, ' the passes and the series the fetches kept',
    { flag: '--check', off: '', on: ', writing nothing', turns: false }, '.'
  ],
  'tidemark downloads': [
    { lead: 'Print' }, ' how many times GitHub has served the AVISO tar each release carries.'
  ],
  'tidemark fetch coast': [
    { lead: 'Fetch' }, { flag: '--refresh', off: ' the', on: ' the newest', turns: true },
    ' OpenStreetMap coastline osmdata derives, cut to the box around every gauge',
    { flag: '--refresh', off: '', on: ', replacing the cut held', turns: false }, '.'
  ],
  'tidemark fetch gauges': [
    { lead: 'Fetch' }, { flag: '--refresh', off: ' the newest water levels', on: ' the whole series', turns: true },
    ' of ', { blank: 'GAUGES' }, { flag: '--refresh', off: '', on: ' again', turns: false }, '.'
  ],
  'tidemark fetch geoid': [
    { lead: 'Fetch the GEOID18 grid' }, ' NGS publishes, as PROJ’s CDN serves it, into `data/geoid/`.'
  ],
  'tidemark fetch gnss': [
    { lead: 'Fetch' }, { flag: '--refresh', off: ' the', on: ' the newest', turns: true },
    ' GNSS station velocities the Nevada Geodetic Laboratory publishes', { flag: '--refresh', off: '', on: ', replacing the table held', turns: false }, '.'
  ],
  'tidemark fetch tides': [
    { lead: 'Fetch' }, ' the EC2015 tidal database', { flag: '--refresh', off: '', on: ' again, replacing the cut held', turns: false },
    ' and the predicted tide at each station a head reads, into `data/gauges/`.'
  ],
  'tidemark fetch swot': [
    { lead: 'Fetch every SWOT pass' }, ' at ', { blank: 'LEVELS' }, ' within reach of a gauge, sending ',
    { blank: '--threads', labels: { '': 'all its' } }, ' requests at once.'
  ],
  'tidemark login aviso': [
    { flag: '--check', off: 'Log in to', on: 'Check the login for', turns: true },
    { lead: ' AVISO+' }, { flag: '--check', off: '', on: ', writing nothing', turns: false }, '.'
  ],
  'tidemark login earthdata': [
    { flag: '--check', off: 'Log in to', on: 'Check the login for', turns: true },
    { lead: ' NASA Earthdata' }, { flag: '--check', off: '', on: ', writing nothing', turns: false }, '.'
  ],
  'tidemark login usgs': [
    { flag: '--check', off: 'Log in to', on: 'Check the login for', turns: true },
    { lead: ' USGS' }, { flag: '--check', off: '', on: ', writing nothing', turns: false }, '.'
  ],
  'tidemark measure': [
    { flag: '--check', off: 'Rebuild', on: 'Check', turns: true }, ' ', { lead: 'how far SWOT departs from each gauge' },
    { flag: '--check', off: ' from', on: ' against', turns: false }, ' the samples and the series the fetches kept',
    { flag: '--check', off: '', on: ', writing nothing', turns: false }, '.'
  ],
  'tidemark pack': [
    { lead: 'Pack' }, ' each source’s files under `data/` into the tar a release carries for it.'
  ],
  'tidemark present': [
    { lead: 'Play' }, ' ', { blank: 'NAME' }, ' in the browser, building it',
    { flag: '--rebuild', off: ' where it is out of date', on: ' again first', turns: true }, '.'
  ],
  'tidemark schedule': [
    { flag: '--check', off: 'Rebuild', on: 'Check', turns: true }, ' ', { lead: 'the pass schedule' },
    { flag: '--check', off: ' from', on: ' against', turns: false }, ' the passes the fetch kept',
    { flag: '--check', off: '', on: ', writing nothing', turns: false }, '.'
  ],
  'tidemark tune': [
    { lead: 'Write' }, ' the setting the sweep picks and the best setting under each transfer at each radius from the sweep `tidemark run sweep` computes.'
  ],
  'tidemark run': [
    { lead: 'Compute' }, ' ', { blank: 'STEPS' }, ', comparing each gauge with the ',
    { blank: '--quality-flag' }, ' SWOT samples within ', { blank: '--radius-m' },
    ' meters of it, both converted to ',
    { blank: '--reference', labels: { ellipsoid: 'the ellipsoid', navd88: 'NAVD 88' } }, '.'
  ]
}
/**
 * Every subcommand the panel offers, meaning each one a sentence covers, in the
 * order the render task lists them.
 */
export const OFFERED: readonly Subcommand[] = SUBCOMMANDS.filter(subcommand => subcommand.name in SENTENCES)

/**
 * Writes a distance in meters as the kilometers a reader says it in.
 */
function kilometers(meters: number): string {
  return `${(meters / 1000).toLocaleString('en-US')} km`
}
