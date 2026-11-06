import type { Box, Point } from '@tidemark/kit/drawing'

import { PALETTE }      from '../identity/palette.ts'
import type { Fitting } from './type.ts'

/**
 * A band of the chart's water, a stroke `width` wide along the shore taking
 * `share` of Toronto Mid against the deep water, so the bands step out from
 * the shore and darken as they go.
 */
interface Band {
  share : number
  width : number
}

/**
 * The cartouche off Downeast, a box filled with the deep water and ruled twice,
 * the inner rule `inset` inside the outer, holding the edition's label at
 * `label` pixels, the version at `version`, a rule `rule` in from either side,
 * and the address at `address`, the label standing the first of `gaps` below
 * the box's top and each line after it the next of `gaps` below the one above.
 */
interface Cartouche {
  address : number
  box     : Box
  gaps    : readonly number[]
  inset   : number
  label   : number
  rule    : number
  version : number
}

/**
 * The base card's chart, the whole coast fitted to a plate `frame` and moved
 * `shift` across the card, less every ring of the coastline lying wholly east
 * of `cut.longitude` and south of `cut.latitude`, which is Nova Scotia's shore
 * cut with a straight edge where the coastline's box ends. A neatline stands
 * `inset` in from the edge, its scale of minutes running `band` deep in checks
 * `checks` degrees long. Each gauge's cross reaches `arm` from its middle. A
 * graticule rules the water every `graticule` degrees, leaving `clear` around
 * the lettering, and a whole degree at least `corner` from a corner of the
 * neatline takes a tick `tick` long and a label `label` pixels tall in the
 * margin. The neatline's inner rule, its ticks, and the cartouche's inner rule
 * are struck `weight` wide. The wordmark's ink stands `ink` wide from its top
 * left at `wordmark`, the tagline `tagline.size` pixels tall standing
 * `tagline.under` below the foot of the wordmark's own box, past the streaks
 * beneath its monogram, and `tagline.indent` in from the ink's left edge.
 */
export interface Chart {
  arm       : number
  band      : number
  bands     : readonly Band[]
  cartouche : Cartouche
  checks    : number
  clear     : number
  corner    : number
  cut       : { latitude: number, longitude: number }
  frame     : { height: number, width: number }
  graticule : number
  ink       : number
  inset     : number
  label     : number
  shift     : Point
  tagline   : { indent: number, size: number, under: number }
  tick      : number
  weight    : number
  wordmark  : Point
}

/**
 * The section card's night, its horizon `horizon` down the card and the light
 * the monogram makes there standing `mark` wide, glowing out to `glow.radius`
 * at `glow.strength`. The halo rises round a middle `rise` of the monogram's
 * height above the horizon, its luminous ring at `ring` and its fine ring at
 * `inner`, lettered `rim` past the fine ring in capitals `letters.size` pixels
 * tall, `letters.tracking` of that size apart, round no more than `sweep`
 * degrees, `gap` past each end of which a dot `dot` across stands. The stars
 * fall `stars.count` from the seed `stars.seed`, clear of each box in
 * `clear`. The monogram's own horizon and the streaks beneath it come from the
 * drawing `docs:render` writes. The title sets `title.width` wide from
 * `title.max` down to `title.min` pixels in no more than `title.most` lines,
 * from `title.top` down to `title.above` over the ring, under the breadcrumb
 * `crumb.size` pixels tall between rules `crumb.rule` long, standing
 * `crumb.gap` over the title.
 */
export interface Halo {
  clear   : readonly Box[]
  crumb   : { gap: number, rule: number, size: number }
  dot     : number
  gap     : number
  glow    : { radius: number, strength: number }
  horizon : number
  inner   : number
  letters : { size: number, tracking: number }
  mark    : number
  rim     : number
  ring    : number
  rise    : number
  stars   : { count: number, seed: number }
  sweep   : number
  title   : Fitting & { above: number, top: number }
}

/**
 * Every preview card the site draws, `width` by `height`, the base card's
 * chart and the section card's halo, beside the touch icon drawn `icon` pixels
 * a side.
 */
export interface Preview {
  chart  : Chart
  halo   : Halo
  height : number
  icon   : number
  width  : number
}

/**
 * The palette's color each part of a card is painted in, by the part it
 * paints.
 */
export const TONES = {
  dark : PALETTE.dark,
  deep : PALETTE['toronto-night'],
  ink  : PALETTE.ground,
  land : PALETTE['dark-sink'],
  pale : PALETTE['toronto-pale'],
  sand : PALETTE.cashmere
} as const
export const PREVIEW: Preview = {
  height : 630,
  icon   : 180,
  width  : 1200,

  chart: {
    arm       : 7,
    band      : 8,
    checks    : 5 / 60,
    clear     : 12,
    corner    : 30,
    cut       : { latitude: 44.95, longitude: -66.5 },
    frame     : { height: 490, width: 720 },
    graticule : 0.5,
    ink       : 722,
    inset     : 30,
    label     : 14,
    shift     : [62, 42],
    tagline   : { indent: 2, size: 31, under: 3 },
    tick      : 10,
    weight    : 1.4,
    wordmark  : [412, 344],

    bands: [
      { share: 0.08, width: 110 }, { share: 0.14, width: 76 }, { share: 0.21, width: 48 },
      { share: 0.3, width: 26 }, { share: 0.42, width: 10 }
    ],

    cartouche: {
      address : 26,
      box     : [872, 66, 262, 210],
      gaps    : [31, 7, 9, 17],
      inset   : 6,
      label   : 18,
      rule    : 28,
      version : 84
    }
  },

  halo: {
    clear   : [[250, 20, 700, 280], [380, 280, 440, 206]],
    crumb   : { gap: 20, rule: 40, size: 20 },
    dot     : 2.8,
    gap     : 14,
    glow    : { radius: 470, strength: 0.34 },
    horizon : 486,
    inner   : 110,
    letters : { size: 23, tracking: 0.22 },
    mark    : 150,
    rim     : 10,
    ring    : 150,
    rise    : 0.32,
    stars   : { count: 96, seed: 7 },
    sweep   : 150,
    title   : { above: 30, max: 92, min: 60, most: 2, top: 22, width: 590 }
  }
}

/**
 * One form a card is written in, under the extension it takes beside the page
 * naming it and the media type it is served as, `width` pixels wide at the
 * card's own width to height.
 */
export interface Rendition {
  extension : string
  type      : 'image/png' | 'image/webp'
  width     : number
}

/**
 * Each form a card is written in: the card itself, which a link preview reads,
 * and the copy the sandbox's trays show, at least twice the widest a tray
 * draws a picture, 332 pixels in the one column a narrow screen leaves, on a
 * multiple of 40 so the card's 40 to 21 keeps a whole height.
 */
export const RENDITIONS = {
  card : { extension: '.png',  type: 'image/png',  width: PREVIEW.width },
  tray : { extension: '.webp', type: 'image/webp', width: 680 }
} as const satisfies Record<string, Rendition>

/**
 * The form a card at `file` is written in, by its extension.
 *
 * Returns:
 *   The rendition, or `undefined` where no card is written under that
 *   extension.
 */
export const renditionAt = (file: string): Rendition | undefined =>
  Object.values(RENDITIONS).find(({ extension }) => file.endsWith(extension))
