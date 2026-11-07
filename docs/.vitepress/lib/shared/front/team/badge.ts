import * as svg from '@tidemark/kit/drawing'

import stamp from '../../../rendered/stamp.svg?raw'

import measured from '../../../rendered/title.json' with { type: 'json' }

import { Blank, ruling, spanned } from './blank.ts'
import type { Party }     from './disk.ts'
import * as schemas       from './schemas.ts'
import type { Side }      from './stage.ts'
import { listed }         from '../../common/listed.ts'
import { of }             from '../../drawing/paint.ts'

/**
 * One name a column of the badge calls, where its baseline stands, the rule
 * beneath it, and the row of the column that takes the pointer for it.
 */
interface Call {
  name : string
  row  : svg.Box
  rule : svg.Attributes
  x    : number
  y    : number
}

/**
 * A column of names laid over the badge, as the box it is placed in over the
 * badge, each side written as a percentage of the badge's size, its own box,
 * the end of each name set flush to the plumb line, and each name it calls,
 * in capitals `size` high set `spacing` of their size apart.
 */
export interface Column {
  anchor  : 'end' | 'start'
  box     : svg.Box
  calls   : readonly Call[]
  placed  : readonly [left: string, top: string, across: string, down: string]
  size    : number
  spacing : number
}

/**
 * What the badge stamps, meaning the address under the wordmark, the
 * affiliation its rim reads over the top and along the foot while no party is
 * held, and each party, whose role and place it reads there while that party
 * is held.
 */
export interface Stamping {
  address     : string
  affiliation : readonly [over: string, under: string]
  parties     : readonly Party[]
}

/**
 * The wordmark the badge stamps, the name with the monogram alone as its m,
 * read from its own file with the sheet that colors it left behind, so the
 * badge colors the monogram and the letters from its own classes.
 */
const WORDMARK = svg.drawnIn(stamp)

/**
 * What the badge's rim reads over the top and along the foot while `say`
 * names what the section shows, marked shown where it is the reading at rest
 * and hidden otherwise until the section shows it.
 */
function reading(blank: Blank, say: string, words: readonly [over: string, under: string]): string {
  const [over, under]         = words
  const shown: svg.Attributes = say === 'rest' ? { 'data-shown': '' } : {}
  return svg.el('g', { class: of('disk-reading'), 'data-say': say, ...shown }, [
    blank.stamped('names', [[over], 'disk-said']),
    blank.stamped('foot', [[under], 'disk-said'])
  ])
}

/**
 * The team's benchmark disk at the middle of the section, its rim reading the
 * affiliation while no party is held, or the role and the place of the party
 * held, beside the wordmark, the address under it, and the plumb line hanging
 * between the two columns of names laid over it. It reads as one image named
 * for what it stamps at rest, and every reading but the one marked shown stays
 * hidden.
 *
 * Args:
 *   stamping : What the badge stamps.
 *   spec     : Where each part of the stamping stands.
 */
export function badge(stamping: Stamping, spec: schemas.Disk = schemas.DISK): string {
  const { mark, plumb } = spec
  const blank           = new Blank(spec, 'tm-disk')
  const { middle }      = blank
  const { ink }         = measured
  const scale           = mark.width / ink.wide
  const readings        = [
    reading(blank, 'rest', stamping.affiliation),
    ...stamping.parties.map((party, at) => reading(blank, String(at), [party.role, party.place]))
  ]
  const label           = `A benchmark disk stamped with ${listed(stamping.affiliation)} around its rim `
                        + `and the wordmark over ${stamping.address}`

  return blank.root(label, [
    ...blank.struck(readings),
    svg.el('svg', {
      'aria-hidden' : 'true',
      class         : of('disk-mark'),
      height        : WORDMARK.down * scale,
      viewBox       : WORDMARK.viewBox,
      width         : WORDMARK.across * scale,
      x             : middle - (ink.x0 + ink.x1) / 2 * scale,
      y             : mark.y - (ink.y0 + ink.y1) / 2 * scale
    }, [WORDMARK.inked]),
    svg.words(stamping.address.toUpperCase(), {
      'aria-hidden'    : 'true',
      class            : of('disk-address'),
      'font-size'      : spec.address.size,
      'letter-spacing' : `${spec.address.spacing}em`,
      x                : spec.address.x,
      y                : spec.address.y
    }),
    svg.el('path', { class: of('disk-plumb'), d: svg.plumb(middle, plumb.from, plumb.to) }),
    svg.circle([middle, plumb.y], plumb.bob, { class: of('disk-bob') })
  ])
}

/**
 * Writes the box a name's row takes as the attributes a `rect` carries.
 */
export function rowOf({ row: [x, y, width, height] }: Call): Record<string, string> {
  return { height: svg.fmt(height), width: svg.fmt(width), x: svg.fmt(x), y: svg.fmt(y) }
}

/**
 * Writes where a name stands, at the `size` its column sets, as the attributes
 * a `text` carries.
 */
export function calledAt({ x, y }: Call, size: number): Record<string, string> {
  return { 'font-size': svg.fixed(size, 2), 'x': svg.fixed(x, 2), 'y': svg.fixed(y, 2) }
}

/**
 * The column of names laid over the badge on `side` of its plumb line, each
 * set flush to the line with a rule beneath it as wide as its letters run. The
 * names stand one pitch apart, as `rows` names would from the column's top to
 * its foot, and center down the column, so the longer column sets the pitch
 * for both.
 *
 * Args:
 *   names : What the column calls, from the top.
 *   side  : Which side of the plumb line the column stands on.
 *   rows  : How many names the longer column calls.
 *   spec  : Where the badge lays its columns.
 */
export function column(
  names : readonly string[],
  side  : Side,
  rows  : number       = names.length,
  spec  : schemas.Disk = schemas.DISK
): Column {
  const { across, down, inset, size, spacing, top, within } = spec.roll
  const { advance } = spec.letters
  const authors     = side === 'authors'
  const left        = spec.size / 2 + (authors ? -within - across : within)
  const pitch       = rows > 1 ? (down - size) / (rows - 1) : 0
  const first       = (down - (names.length - 1) * pitch) / 2
  const row         = down / names.length
  const share       = (value: number): string => svg.percent(value / spec.size)

  return {
    anchor  : authors ? 'end' : 'start',
    box     : [0, 0, across, down],
    placed  : [share(left), share(top), share(across), share(down)],
    size    : size,
    spacing : spacing,
    calls   : names.map((name, at) => {
      const { drop, rule } = spec.roll
      const wide           = spanned({ advance, size, spacing }, name)
      const x              = authors ? across - inset : inset
      const y              = first + at * pitch + size * drop
      const from           = authors ? x - wide : x
      return {
        name : name,
        row  : [0, at * row, across, row],
        rule : ruling(svg.level(y + size * rule, from, from + wide)),
        x    : x,
        y    : y
      }
    })
  }
}
