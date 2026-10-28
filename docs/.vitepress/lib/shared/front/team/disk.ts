import * as svg from '@tidemark/kit/drawing'

import stamp                                        from '../../../rendered/stamp.svg?raw'
import measured                                     from '../../../rendered/title.json' with { type: 'json' }
import { type Author, Blank }                       from './blank.ts'
import { DISK, type Disk, PARTNER, type Partnered } from './schemas.ts'
import { listed }                                   from '../../common/listed.ts'

/**
 * What the disk is stamped with, as the authors around its rim, the
 * affiliation along its foot, and the address under the wordmark.
 */
export interface Stamping {
  address     : string
  affiliation : readonly string[]
  authors     : readonly Author[]
}

/**
 * One partner the team works with, as the role stamped over the top of its
 * disk's rim, the lines its name stands in at the middle, the place stamped
 * along the foot, and the sentence a screen reader takes the disk for.
 */
export interface Partner {
  label : string
  name  : readonly string[]
  place : string
  role  : string
}

/**
 * The wordmark the disk stamps, the name with the monogram alone as its m,
 * read from its own file with the sheet that colors it left behind, so the
 * disk colors the monogram and the letters from its own classes.
 */
const WORDMARK = svg.drawnIn(stamp)

/**
 * The benchmark disk the team is stamped on, with each author's name over the
 * top of the rim linked to their profile, the affiliation along its foot, a
 * dot either side between them, a surveyor's cross over the wordmark, and the
 * address under it. It reads as a group named for everything stamped on it,
 * so a screen reader reaches each name's link inside it.
 *
 * Args:
 *   stamping : What the disk is stamped with.
 *   spec     : Where each part of the stamping stands.
 */
export function benchmarkDisk(stamping: Stamping, spec: Disk = DISK): string {
  const { cross, mark } = spec
  const blank           = new Blank(spec, 'tm-disk')
  const { middle }      = blank
  const { ink }         = measured
  const scale           = mark.width / ink.wide
  const arm             = cross.arm / 2
  const crossed         = [
    svg.level(cross.y, middle - arm, middle + arm),
    svg.plumb(middle, cross.y - arm, cross.y + arm)
  ]
  const named           = listed(stamping.authors.map(author => author.name))
  const label           = `A benchmark disk stamped with ${named} around its rim, `
                        + `${listed(stamping.affiliation)} along its foot, and the wordmark over `
                        + stamping.address

  return blank.root(label, [
    ...blank.struck(blank.linked(stamping.authors, spec.link), [stamping.affiliation, 'tm-disk-affiliation']),
    svg.el('path', { class: 'tm-disk-cross', d: crossed.join(' ') }),
    svg.circle([middle, cross.y], cross.ring, { class: 'tm-disk-cross' }),
    svg.el('svg', {
      'aria-hidden' : 'true',
      class         : 'tm-disk-mark',
      height        : WORDMARK.down * scale,
      viewBox       : WORDMARK.viewBox,
      width         : WORDMARK.across * scale,
      x             : middle - (ink.x0 + ink.x1) / 2 * scale,
      y             : middle - (ink.y0 + ink.y1) / 2 * scale
    }, [WORDMARK.inked]),
    svg.words(stamping.address.toUpperCase(), {
      'aria-hidden' : 'true',
      class         : 'tm-disk-address',
      ...spec.address
    })
  ], 'group')
}

/**
 * A partner's disk, struck like the team's but smaller, with the partner's role
 * over the top of its rim, its name at the middle in the lines it stands in,
 * and its place along the foot.
 *
 * Args:
 *   partner : Who the disk is stamped for.
 *   id      : The name its lettering's paths are written under, one no other
 *     disk on the page takes.
 *   spec    : Where each part of the stamping stands.
 */
export function partnerDisk(partner: Partner, id: string, spec: Partnered = PARTNER): string {
  const { drop, leading, size, solo } = spec.name
  const blank                         = new Blank(spec, id)
  const { middle }                    = blank
  const high                          = partner.name.length > 1 ? size : solo
  const first                         = middle - (partner.name.length - 1) * high * leading / 2 + high * drop

  return blank.root(partner.label, [
    ...blank.struck(
      [blank.stamped('names', [[partner.role], 'tm-disk-role'])],
      [[partner.place], 'tm-disk-place']
    ),
    svg.el('text', { class: 'tm-disk-partner', 'font-size': high }, partner.name.map((line, at) =>
      svg.el('tspan', { x: middle, y: first + at * high * leading }, [svg.escape(line)])))
  ])
}
