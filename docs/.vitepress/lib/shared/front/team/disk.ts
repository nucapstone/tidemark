import * as svg from '@tidemark/kit/drawing'

import { Blank, ruling } from './blank.ts'
import * as schemas      from './schemas.ts'
import { of }            from '../../drawing/paint.ts'
import { OFFSITE }       from '../../site/constants.ts'

/**
 * A drawing a coin sets at its middle, as the address of its file beside the
 * words naming who or what it shows.
 */
interface Drawing {
  href  : string
  shows : string
}

/**
 * One party the section names, by the name a column of the badge calls it,
 * the name its coin stamps over the top of its rim, the role and the place
 * the badge reads out while it is held, and the sentence a screen reader takes
 * its coin for, beside the drawing at the coin's middle where one stands.
 */
export interface Party {
  called   : string
  label    : string
  name     : string
  place    : string
  role     : string
  drawing? : Drawing
}

/**
 * One profile a teammate's mark links to, as the service beside the address.
 */
export type Profile = readonly [service: schemas.Service, href: string]

/**
 * A teammate, whose coin turns over to the marks of their profiles under their
 * GitHub login.
 */
export interface Teammate extends Party {
  login    : string
  profiles : readonly Profile[]
}

/**
 * The middle of a coin, its drawing cut to a circle on its own paper and
 * framed, or where no drawing stands yet the surveyor's cross.
 */
function drawn(blank: Blank<schemas.Struck>, drawing?: Drawing): string[] {
  const { center, middle, spec } = blank
  if (!drawing) {
    const { arm, ring } = spec.cross
    const reach         = [middle - arm, middle + arm] as const
    return [
      svg.el('path', {
        'aria-hidden' : 'true',
        class         : of('disk-cross'),
        d             : `${svg.level(middle, ...reach)} ${svg.plumb(middle, ...reach)}`
      }),
      svg.circle(center, ring, { 'aria-hidden': 'true', class: of('disk-cross') })
    ]
  }
  const cut = spec.drawing
  return [
    svg.el('clipPath', { id: `${blank.id}-cut` }, [svg.circle(center, cut)]),
    svg.circle(center, cut, { class: of('disk-paper') }),
    svg.el('image', {
      'aria-label'        : drawing.shows,
      'clip-path'         : `url(#${blank.id}-cut)`,
      height              : cut * 2,
      href                : drawing.href,
      preserveAspectRatio : 'xMidYMid slice',
      role                : 'img',
      width               : cut * 2,
      x                   : middle - cut,
      y                   : middle - cut
    }),
    svg.circle(center, cut, { class: of('disk-frame') })
  ]
}

/**
 * One mark of a turned coin as a link to the profile, a still circle about its
 * place taking the pointer, over the service's glyph carried in three nested
 * legs. A mark a pointer rests on glides to the coin's middle across all three
 * and grows on the last, while the other steps aside smaller, each by the
 * shares of the coin's size its style sets.
 *
 * Args:
 *   blank   : The coin the mark is struck on.
 *   glyph   : The service's glyph.
 *   marks   : How the marks stand on the coin.
 *   name    : Whose profile the mark links to.
 *   profile : The service and the address it links to.
 *   side    : Which side of the middle the mark stands on, -1 to the left, 1
 *     to the right, and 0 at the middle for a mark alone.
 */
function linked(
  blank   : Blank,
  glyph   : schemas.Glyph,
  marks   : schemas.Marks,
  name    : string,
  profile : Profile,
  side    : number
): string {
  const [service, href]              = profile
  const { apart, reach, size }       = side === 0 ? marks.alone : marks.pair
  const { aside, grown, kept, lone } = marks.stage
  const { middle }                   = blank
  const at                           = [middle + side * apart, middle] as const
  const share                        = (value: number): string => svg.percent(value / blank.spec.size)
  const placed                       = [
    `--tm-mark-aside:${share(side * aside)}`, `--tm-mark-at:${share(at[0])} ${share(at[1])}`,
    `--tm-mark-grown:${side === 0 ? lone : grown}`, `--tm-mark-kept:${kept}`,
    `--tm-mark-to:${share(-side * apart)}`
  ]
  const shown                        = svg.el('svg', {
    'aria-hidden' : 'true',
    class         : of('disk-glyph'),
    height        : size,
    viewBox       : `0 0 ${glyph.width} ${glyph.height}`,
    width         : size,
    x             : at[0] - size / 2,
    y             : at[1] - size / 2
  }, [glyph.body])
  const legs                         = (['disk-glide', 'disk-leg', 'disk-grow'] as const)
    .reduceRight((inside, role) => svg.el('g', { class: of(role) }, [inside]), shown)

  return svg.el('a', {
    ...OFFSITE,
    'aria-label'   : `${name} on ${schemas.NAMED[service]}`,
    class          : of('disk-link'),
    'data-service' : service,
    href,
    style          : placed.join(';')
  }, [svg.circle(at, reach, { class: of('disk-reach') }), legs])
}

/**
 * The name a coin stamps over the top of its rim, with the rule beneath it.
 */
function named(blank: Blank<schemas.Struck>, name: string): string[] {
  return [
    svg.el('path', ruling(blank.ruled(name.toUpperCase(), blank.spec.rule))),
    blank.stamped('names', [[name], 'disk-name'])
  ]
}

/**
 * A party's coin face up, struck like the badge but smaller, its name over the
 * top of its rim and its drawing, or the surveyor's cross, at its middle. It
 * reads as a group named by the sentence the party gives it, holding the
 * drawing named for who or what it shows.
 *
 * Args:
 *   party : Who the coin is struck for.
 *   id    : The name its paths are written under, one no other coin on the
 *     page takes.
 *   spec  : Where each part of the coin stands.
 */
export function face(party: Party, id: string, spec: schemas.Struck = schemas.STRUCK): string {
  const blank = new Blank(spec, id)
  return blank.root(party.label, [
    ...blank.struck(named(blank, party.name)),
    ...drawn(blank, party.drawing)
  ], 'group')
}

/**
 * A teammate's coin turned over, the same rim with their name over the top and
 * their GitHub login along the foot, and the marks of their profiles struck
 * across its plate, each a link a screen reader names for the profile it
 * opens.
 *
 * Args:
 *   teammate : Whose coin turns over.
 *   glyphs   : Each service's glyph.
 *   id       : The name its paths are written under, one no other coin on the
 *     page takes.
 *   marks    : How the marks stand on the coin.
 *   spec     : Where each part of the coin stands.
 */
export function reverse(
  teammate : Teammate,
  glyphs   : schemas.Glyphs,
  id       : string,
  marks    : schemas.Marks  = schemas.MARKS,
  spec     : schemas.Struck = schemas.STRUCK
): string {
  const blank        = new Blank(spec, id)
  const { profiles } = teammate
  const side         = (at: number): number => profiles.length > 1 ? at * 2 - 1 : 0

  return blank.root(`${teammate.name}’s profiles`, [
    ...blank.struck(named(blank, teammate.name), [[teammate.login], 'disk-login']),
    svg.circle(blank.center, spec.drawing, { class: of('disk-plate') }),
    ...profiles.map((profile, at) =>
      linked(blank, glyphs[profile[0]], marks, teammate.name, profile, side(at)))
  ], 'group')
}
