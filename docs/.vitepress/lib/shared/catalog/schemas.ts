import values from '@tidemark/kit/manifest.json' with { type: 'json' }

import type { Icon } from '../gauges/lanes/steps.ts'
import { huedOf }    from '../gauges/map/stations.ts'
import { swatch }    from '../identity/palette.ts'

/**
 * The chart the Station Catalog's card draws, `narrow` tall on a phone's
 * column, which the width query `below` holds, `wide` tall on a desktop's, and
 * `compact` tall on a compact card, its pins scaled down in proportion on a
 * plate narrower than `full`, so the gauges around Portland stay apart.
 * A gauge in focus is named `away` times as far off its pin as a town is,
 * since the site grows the gauge in focus by about that much.
 */
export interface Chart {
  away    : number
  below   : string
  compact : number
  full    : number
  narrow  : number
  wide    : number
}

/**
 * The hues the values of a column take, `values` for each value of any column
 * in the order the gauges most hold them, beside the hue each standing of a
 * gauge takes for `anchor`, which keeps the hues the site gives an anchor and a
 * target everywhere, and the hue an empty gauge takes.
 */
export interface Hues {
  empty    : string
  standing : Readonly<Record<'false' | 'true', string>>
  values   : readonly string[]
}

/**
 * One place a rebuild fills the catalog's columns from, named as the
 * catalog's table of columns names it where a column is filled from that place
 * alone, beside the short name the ledger's row takes and the icon the fetch's
 * lanes draw for that kind of place.
 */
export interface Place {
  filled : string
  icon   : Icon
  short  : string
}

/**
 * The ring of every gauge on the card's band, a segment per gauge `r` from the
 * middle of a square `size` across, with `gap` degrees between two segments.
 */
export interface Ring {
  gap  : number
  r    : number
  size : number
}

/**
 * A town the chart names beside its gauge, on the side of the pin the coast
 * leaves clear.
 */
export interface Town {
  side    : 'east' | 'south' | 'west'
  station : string
  text    : string
}

/**
 * The numbers and the words that tune the Station Catalog's figure, meaning its
 * chart, the hues its values take, each place a rebuild fills a column from in
 * the order the ledger stands them, the ring on its card's band, and the towns
 * its chart names.
 */
export const CATALOG: {
  chart  : Chart
  hues   : Hues
  places : readonly Place[]
  ring   : Ring
  towns  : readonly Town[]
} = {
  chart : { away: 1.4, below: values.below[40], compact: 206, full: 430, narrow: 300, wide: 440 },
  ring  : { gap: 3.2, r: 19, size: 48 },

  hues: {
    empty    : swatch('muted'),
    standing : { false: huedOf('target')['--tm-hue'], true: huedOf('anchor')['--tm-hue'] },
    values   : [swatch('toronto-shown'), swatch('seacaller-shown'), swatch('ube-shown'), swatch('cashmere-shown')]
  },

  places: [
    { filled: 'The ERDDAP', icon: 'server', short: 'ERDDAP' },
    { filled: 'CO-OPS', icon: 'server', short: 'CO-OPS' },
    { filled: 'The Hohonu dashboard', icon: 'server', short: 'Hohonu' },
    { filled: 'The USGS Water Data API', icon: 'server', short: 'USGS' },
    { filled: 'NGS', icon: 'server', short: 'NGS' },
    { filled: 'VDatum', icon: 'server', short: 'VDatum' },
    { filled: 'The vendor and CO-OPS', icon: 'join', short: 'Vendor' },
    { filled: 'CO-OPS, NGS, VDatum, and USGS', icon: 'join', short: 'Offset' },
    { filled: 'The previous table', icon: 'keep', short: 'Previous table' }
  ],

  towns: [
    { side: 'west', station: 'NWLON_8418150', text: 'Portland' },
    { side: 'west', station: 'USGS_tide_Augusta_ME', text: 'Augusta' },
    { side: 'south', station: 'NWLON_8413320', text: 'Bar Harbor' },
    { side: 'west', station: 'NWLON_8410140', text: 'Eastport' }
  ]
}
