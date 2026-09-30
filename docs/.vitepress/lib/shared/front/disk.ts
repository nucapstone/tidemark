import title from '../../../../assets/title.svg?raw'

import { DISK, type Disk, PARTNER, type Partnered, type Rim } from './schemas.ts'
import * as svg                                               from '../svg.ts'

/**
 * What the disk is stamped with, as the authors around its rim, the
 * affiliation along its foot, and the address under the wordmark.
 */
export interface Stamping {
  address     : string
  affiliation : readonly string[]
  authors     : readonly string[]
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
 * One line of a rim's lettering, as the words it stamps beside the class that
 * colors them.
 */
type Lettering = readonly [words: readonly string[], role: string]

/**
 * A list of names as a sentence says them, the last joined on by `and`.
 */
const LISTED = new Intl.ListFormat('en', { type: 'conjunction' })
/**
 * The hero's wordmark, read from its own file with the sheet that colors it
 * left behind, so the disk colors the monogram and the letters from its own
 * classes.
 */
const WORDMARK = svg.drawnIn(title)

/**
 * The unstruck disk a rim sets out, which strikes every part of a disk about
 * its middle, meaning its rings, its two lines of lettering, the dots between
 * them, and the element a page embeds it as.
 */
class Blank {
  readonly middle : number
  readonly spec   : Rim

  constructor(spec: Rim) {
    this.middle = spec.size / 2
    this.spec   = spec
  }

  /**
   * Where a point stands `radius` from the middle, `degrees` clockwise from the
   * top.
   */
  at(radius: number, degrees: number): svg.Point {
    return svg.polar([this.middle, this.middle], radius, degrees - 90)
  }

  /**
   * The disk as a page embeds it, named for a screen reader as `label` and
   * holding `parts`.
   */
  root(label: string, parts: readonly string[]): string {
    const { size } = this.spec
    return svg.root([0, 0, size, size], { 'aria-label': label, class: 'tm-disk', role: 'img' }, parts)
  }

  /**
   * The rings the disk is struck with, its lettering over the top of the rim
   * and along its foot, and a dot either side between them, each path named
   * from `id`.
   */
  struck(id: string, over: Lettering, under: Lettering): string[] {
    const { dots, foot, names } = this.spec
    return [
      svg.el('defs', {}, [
        this.#arc(`${id}-names`, names.radius, -names.span, names.span),
        this.#arc(`${id}-foot`, foot.radius, 180 + foot.span, 180 - foot.span)
      ]),
      ...(['face', 'lip', 'inner'] as const).map(ring =>
        svg.circle([this.middle, this.middle], this.spec[ring], { class: `tm-disk-${ring}` })),
      this.#stamped(`${id}-names`, over),
      this.#stamped(`${id}-foot`, under),
      ...[-dots.at, dots.at].map(at =>
        svg.circle(this.at(dots.radius, at), dots.size, { class: 'tm-disk-dot' }))
    ]
  }

  /**
   * A path `radius` from the middle running from `from` degrees round to `to`,
   * clockwise over the top where `to` is the greater and back under the bottom
   * where it is not. Its ends are written to hundredths, because a tenth at the
   * end of an arc this long moves the arc's center by a third of a unit.
   */
  #arc(id: string, radius: number, from: number, to: number): string {
    const end = (degrees: number): string => this.at(radius, degrees).map(at => svg.fixed(at, 2)).join(' ')
    return svg.el('path', {
      d  : `M${end(from)} A${svg.fmt(radius)} ${svg.fmt(radius)} 0 `
         + `${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${end(to)}`,
      id : id
    })
  }

  /**
   * One line of the rim's lettering, set in capitals along the path `id`
   * names, centered where the record sets the middle of a line.
   */
  #stamped(id: string, [words, role]: Lettering): string {
    return svg.el('text', { class: `tm-disk-rim ${role}` }, [svg.el('textPath', {
      href          : `#${id}`,
      startOffset   : `${this.spec.centered}%`,
      'text-anchor' : 'middle'
    }, [svg.escape(words.join(' · ').toUpperCase())])])
  }
}

/**
 * The benchmark disk the team is stamped on, with the authors over the top of
 * the rim, the affiliation along its foot, a dot either side between them, a
 * surveyor's cross over the wordmark, and the address under it.
 *
 * Args:
 *   stamping : What the disk is stamped with.
 *   spec     : Where each part of the stamping stands.
 */
export function benchmarkDisk(stamping: Stamping, spec: Disk = DISK): string {
  const { cross, mark } = spec
  const blank           = new Blank(spec)
  const { middle }      = blank
  const scale           = mark.width / WORDMARK.across
  const arm             = cross.arm / 2
  const crossed         = [
    svg.level(cross.y, middle - arm, middle + arm),
    svg.plumb(middle, cross.y - arm, cross.y + arm)
  ]
  const label           = `A benchmark disk stamped with ${LISTED.format(stamping.authors)} around its rim, `
                        + `${LISTED.format(stamping.affiliation)} along its foot, and the wordmark over `
                        + stamping.address

  return blank.root(label, [
    ...blank.struck('tm-disk', [stamping.authors, 'tm-disk-authors'],
      [stamping.affiliation, 'tm-disk-affiliation']),
    svg.el('path', { class: 'tm-disk-cross', d: crossed.join(' ') }),
    svg.circle([middle, cross.y], cross.ring, { class: 'tm-disk-cross' }),
    svg.el('svg', {
      'aria-hidden' : 'true',
      class         : 'tm-disk-mark',
      height        : WORDMARK.down * scale,
      viewBox       : WORDMARK.viewBox,
      width         : mark.width,
      x             : middle - mark.width / 2,
      y             : middle - mark.ink * scale
    }, [WORDMARK.inked]),
    svg.words(stamping.address.toUpperCase(), { class: 'tm-disk-address', ...spec.address })
  ])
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
  const blank                         = new Blank(spec)
  const { middle }                    = blank
  const high                          = partner.name.length > 1 ? size : solo
  const first                         = middle - (partner.name.length - 1) * high * leading / 2 + high * drop

  return blank.root(partner.label, [
    ...blank.struck(id, [[partner.role], 'tm-disk-role'], [[partner.place], 'tm-disk-place']),
    svg.el('text', { class: 'tm-disk-partner', 'font-size': high }, partner.name.map((line, at) =>
      svg.el('tspan', { x: middle, y: first + at * high * leading }, [svg.escape(line)])))
  ])
}
