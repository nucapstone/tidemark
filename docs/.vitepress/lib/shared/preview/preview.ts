import { type ResvgRenderOptions, renderAsync } from '@resvg/resvg-js'
import satori                                   from 'satori'
import sharp                                    from 'sharp'

import { EMBLEMS, PALETTE }          from '../identity/palette.ts'
import { SITE_TITLE }                from '../site/constants.ts'
import { baseCard }                  from './chart.ts'
import { inked }                     from './elements.ts'
import { type Section, sectionCard } from './halo.ts'
import type { Kit }                  from './kit.ts'
import { PREVIEW }                   from './schemas.ts'

/**
 * Everything resvg renders a card with, where satori has already drawn every
 * letter as a path, so resvg reads no face of the system's.
 */
const RENDERING: ResvgRenderOptions = { font: { loadSystemFonts: false } }

/**
 * One page as its preview card shows it, by its own title beside the section
 * it sits in, where a page in a section takes the section card and every other
 * page the base card.
 */
export class Previewed {
  readonly section : Section | undefined
  readonly title   : string

  constructor(title: string, section?: Section) {
    this.section = section
    this.title   = title
  }

  /**
   * Describes what the card shows, for a reader who cannot see it.
   *
   * Args:
   *   kit: The faces, the marks, and the edition the card is drawn from.
   */
  described(kit: Kit): string {
    const { section, title } = this
    const edition            = `${kit.facts.host} and version ${kit.facts.version}`
    return section
      ? `${title}, a page of the ${section.label} section of ${SITE_TITLE}, section ${section.place} of `
      + `${section.total}, over its monogram lit on a night horizon inside a halo lettered ${edition}`
      : `The ${SITE_TITLE} wordmark and tagline across a chart of the Maine coast marking every tide gauge `
      + `the catalog carries, beside a cartouche naming ${edition}`
  }

  /**
   * Lays the card out as an SVG through satori, every letter drawn as a path.
   *
   * Args:
   *   kit: The faces, the marks, and the edition the card is drawn from.
   */
  drawn(kit: Kit): Promise<string> {
    const { section, title } = this
    return satori(section ? sectionCard(kit, section, title) : baseCard(kit), {
      fonts  : kit.fonts,
      height : PREVIEW.height,
      width  : PREVIEW.width
    })
  }
}

/**
 * Rasterizes a card's SVG to a PNG through resvg, off the main thread.
 */
export const rasterized = async (svg: string, options: ResvgRenderOptions = {}): Promise<Buffer> =>
  (await renderAsync(svg, { ...RENDERING, ...options })).asPng()

/**
 * Encodes the PNG `png` as a lossy WebP at quality 75, the quality libwebp's
 * `cwebp` takes when given none, per
 * https://developers.google.com/speed/webp/docs/cwebp.
 */
export const webp = (png: Buffer): Promise<Buffer> => sharp(png).webp({ quality: 75 }).toBuffer()

/**
 * The touch icon, the monogram alone in Cararra centered on a square of
 * Toronto, drawn from `touch.svg` in the colors the palette fills each of its
 * classes with, `PREVIEW.icon` pixels a side.
 *
 * Args:
 *   kit: The marks the icon is drawn from.
 */
export function touchIcon(kit: Kit): Promise<Buffer> {
  const path  = 'docs/assets/identity/touch.svg'
  const fills = Object.fromEntries(
    Object.entries(EMBLEMS[path].fills).map(([name, color]) => [name, PALETTE[color]])
  )
  return rasterized(inked(kit.marks[path], fills), { fitTo: { mode: 'width', value: PREVIEW.icon } })
}
