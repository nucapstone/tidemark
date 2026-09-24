import title from '../../../assets/title.svg?raw'

import { requireString }   from './require-string.ts'
import { DISK, type Disk } from './front-schemas.ts'
import * as svg            from './svg.ts'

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
 * A file's own box and everything it draws, where its opening tag ends at the
 * first `>`.
 */
const DRAWN = /^<svg[^>]*\bviewBox="([^"]+)"[^>]*>(.*)<\/svg>\s*$/su
/**
 * A list of names as a sentence says them, the last joined on by `and`.
 */
const LISTED = new Intl.ListFormat('en', { type: 'conjunction' })
const SHEET  = /<style>.*?<\/style>/su
/**
 * The hero's wordmark, read from its own file with the sheet that colors it
 * left behind, so the disk colors the monogram and the letters from its own
 * classes and nothing the file declares reaches the rest of the page.
 */
const WORDMARK = drawnIn(title)

type Around = (radius: number, degrees: number) => svg.Point

/**
 * Where a point stands `radius` from the middle, `degrees` clockwise from the
 * top.
 */
const aroundOf = (middle: number): Around => (radius, degrees) => {
  const turned = degrees * Math.PI / 180
  return [middle + radius * Math.sin(turned), middle - radius * Math.cos(turned)]
}

/**
 * A path `radius` from the middle running from `from` degrees round to `to`,
 * clockwise over the top where `to` is the greater and back under the bottom
 * where it is not. Its ends are written to hundredths, because a tenth at the
 * end of an arc this long moves the arc's center by a third of a unit.
 */
function arcOf(id: string, around: Around, radius: number, from: number, to: number): string {
  const end = (degrees: number): string => around(radius, degrees).map(at => svg.fixed(at, 2)).join(' ')
  return svg.el('path', {
    d  : `M${end(from)} A${svg.fmt(radius)} ${svg.fmt(radius)} 0 `
       + `${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${end(to)}`,
    id : id
  })
}

/**
 * Reads an SVG file's box, how wide and how tall that box is, and what the
 * file draws, leaving its sheet behind.
 */
function drawnIn(file: string): { across: number, down: number, inked: string, viewBox: string } {
  const [, box, inked]             = DRAWN.exec(file) ?? []
  const viewBox                    = requireString(box, 'the wordmark carries no viewBox')
  const [, , across = 0, down = 0] = viewBox.split(' ').map(Number)
  const drawn                      = requireString(inked, 'the wordmark draws nothing').replace(SHEET, '')
  return { across, down, inked: drawn, viewBox }
}

/**
 * One line of the rim's lettering, set in capitals along the path `id` names,
 * centered where the record sets the middle of a line.
 */
const stamped = (id: string, words: readonly string[], role: string, { centered }: Disk): string =>
  svg.el('text', { class: `tm-disk-rim ${role}` }, [svg.el('textPath', {
    href          : `#${id}`,
    startOffset   : `${centered}%`,
    'text-anchor' : 'middle'
  }, [svg.escape(words.join(' · ').toUpperCase())])])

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
  const { cross, dots, foot, mark, names, size } = spec
  const middle                                  = size / 2
  const around                                  = aroundOf(middle)
  const scale                                   = mark.width / WORDMARK.across
  const arm                                     = cross.arm / 2
  const crossed                                 = [
    svg.level(cross.y, middle - arm, middle + arm),
    svg.plumb(middle, cross.y - arm, cross.y + arm)
  ]

  return svg.root([0, 0, size, size], {
    'aria-label' : `A benchmark disk stamped with ${LISTED.format(stamping.authors)} around its rim, `
                 + `${LISTED.format(stamping.affiliation)} along its foot, and the wordmark over `
                 + stamping.address,
    class        : 'tm-disk',
    role         : 'img'
  }, [
    svg.el('defs', {}, [
      arcOf('tm-disk-names', around, names.radius, -names.span, names.span),
      arcOf('tm-disk-foot', around, foot.radius, 180 + foot.span, 180 - foot.span)
    ]),
    ...(['face', 'lip', 'inner'] as const).map(ring =>
      svg.circle([middle, middle], spec[ring], { class: `tm-disk-${ring}` })),
    stamped('tm-disk-names', stamping.authors, 'tm-disk-authors', spec),
    stamped('tm-disk-foot', stamping.affiliation, 'tm-disk-affiliation', spec),
    ...[-dots.at, dots.at].map(at =>
      svg.circle(around(dots.radius, at), dots.size, { class: 'tm-disk-dot' })),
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
