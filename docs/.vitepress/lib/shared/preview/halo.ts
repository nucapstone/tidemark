import type { JSXElement } from 'satori/jsx'

import title                                  from '../../rendered/title.json' with { type: 'json' }
import type { Point }                         from '../drawing/svg.ts'
import { at, box, card, fillsIn, mark, mono } from './elements.ts'
import type { Kit }                           from './kit.ts'
import { Night }                              from './night.ts'
import { type Halo, PREVIEW, TONES }          from './schemas.ts'

/**
 * The section a page sits in, as the label the site's menu gives it, its place
 * among the sections the site registers, how many it registers, and the color
 * the palette's series gives that place.
 */
export interface Section {
  hue   : string
  label : string
  place : number
  total : number
}

/**
 * A number written with two figures, as the breadcrumb counts the sections.
 */
const figures = (count: number): string => String(count).padStart(2, '0')

/**
 * The section card, the monogram lit on a night horizon in the section's color
 * with a halo half risen round it above the short dashes its light breaks into
 * on the water, lettered with the address and the version, over a ruled
 * breadcrumb naming the section's place and the page's title beneath it. The
 * monogram, its horizon, and its dashes come from the drawing `docs:render`
 * writes, whose zero stands at the monogram's middle on the horizon, scaled to
 * the width the title sets the monogram at.
 *
 * Args:
 *   kit     : The faces, the marks, and the edition the card is drawn from.
 *   section : The section the page sits in.
 *   heading : The page's own title.
 *   spec    : Where each part of the night stands.
 */
export function sectionCard(
  kit     : Kit,
  section : Section,
  heading : string,
  spec    : Halo = PREVIEW.halo
): JSXElement {
  const { hue }           = section
  const { monogram }      = title
  const scale             = spec.mark / monogram.wide
  const [x, y, across]    = kit.risen.box
  const tall              = monogram.tall * scale
  const middle: Point     = [PREVIEW.width / 2, spec.horizon - tall * spec.rise]
  const lit               = new Night(hue, middle, spec)
  const edition           = `${kit.facts.host} · version ${kit.facts.version}`.toUpperCase()
  const { dots, letters } = lit.lettered(kit.faces.numerals, edition)
  const { lines, size }   = kit.faces.title.setting(heading, spec.title)
  const counted           = `section ${figures(section.place)} of ${figures(section.total)}`
  const place             = `${section.label} · ${counted}`.toUpperCase()
  const rule              = (side: 'marginLeft' | 'marginRight'): JSXElement =>
    box({ background: hue, height: 1.5, [side]: 16, width: spec.crumb.rule })

  return card(
    [lit.sky, lit.stars, lit.risen, dots],
    TONES.deep,
    ...letters,
    mark(kit.risen, fillsIn(hue), across * scale,
      at(middle[0] + x * scale, spec.horizon + y * scale)),
    box(at(0, spec.title.top, {
      alignItems     : 'center',
      flexDirection  : 'column',
      height         : middle[1] - spec.ring - spec.title.above - spec.title.top,
      justifyContent : 'center',
      width          : PREVIEW.width
    }),
    box({ alignItems: 'center', marginBottom: spec.crumb.gap },
      rule('marginRight'), mono(place, hue, spec.crumb.size, 0.2), rule('marginLeft')),
    ...lines.map(line => box({
      color      : TONES.ink,
      fontFamily : kit.faces.title.family,
      fontSize   : size,
      lineHeight : 1,
      whiteSpace : 'nowrap'
    }, line)))
  )
}
