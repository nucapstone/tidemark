import type { JSXElement } from 'satori/jsx'

import type { Point }                from '../svg.ts'
import { at, box, card, mark, mono } from './elements.ts'
import type { Kit }                  from './kit.ts'
import { Night }                     from './night.ts'
import { type Halo, PREVIEW, TONES } from './schemas.ts'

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
 * with a halo half risen round it, lettered with the address and the version,
 * over a ruled breadcrumb naming the section's place and the page's title
 * beneath it.
 *
 * Args:
 *   kit     : The faces, the marks, and the edition the card is drawn from.
 *   section : The section the page sits in.
 *   title   : The page's own title.
 *   spec    : Where each part of the night stands.
 */
export function sectionCard(
  kit     : Kit,
  section : Section,
  title   : string,
  spec    : Halo = PREVIEW.halo
): JSXElement {
  const { hue }           = section
  const logo              = kit.marks['docs/assets/logo.svg']
  const tall              = spec.mark * logo.down / logo.across
  const middle: Point     = [PREVIEW.width / 2, spec.horizon - tall * spec.rise]
  const lit               = new Night(hue, middle, spec)
  const named             = `${kit.facts.host} · version ${kit.facts.version}`.toUpperCase()
  const { dots, letters } = lit.lettered(kit.faces.numerals, named)
  const { lines, size }   = kit.faces.title.setting(title, spec.title)
  const counted           = `section ${figures(section.place)} of ${figures(section.total)}`
  const place             = `${section.label} · ${counted}`.toUpperCase()
  const rule              = (side: 'marginLeft' | 'marginRight'): JSXElement =>
    box({ background: hue, height: 1.5, [side]: 16, width: spec.crumb.rule })

  return card(
    [lit.sky, lit.stars, lit.risen, dots, lit.echo, lit.shimmer],
    TONES.deep,
    ...letters,
    mark(logo, { m: hue }, spec.mark, at((PREVIEW.width - spec.mark) / 2, spec.horizon - tall * spec.sunk)),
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
