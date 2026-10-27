import lineage    from '../../rendered/lineage.json' with { type: 'json' }
import { PLATE } from '../drawing/schemas.ts'

/**
 * A file `docs:render` writes for the site from a table the package ships, by
 * its name under `lib/rendered/`, which is a visual's data.
 */
export type Datum = keyof typeof lineage

/**
 * What a file a visual reads is built from, as `Lineal` in
 * `tidemark.docs.lineage` writes it into `lib/rendered/lineage.json`.
 */
export type Lineal = (typeof lineage)[Datum]

/**
 * Where the site's build stands, which every visual's stamp names: the commit
 * its code was read at, the release `[project].version` names, whose tars a
 * release's data is packed in, and the repository both live in.
 */
export interface Provenance {
  commit     : string
  release    : string
  repository : string
  visuals    : readonly Visual[]
}

/**
 * One visual the site places on a page, a widget the theme draws from
 * `OPENINGS` or a drawing `FIGURES` names, as the build reads it.
 */
export interface Visual {
  /**
   * Each file of `DATA` the modules drawing it import, in the order of their
   * names, none for a visual its code alone draws.
   */
  data     : readonly Datum[]
  /**
   * The opening's name or the drawing's file name.
   */
  key      : string
  kind     : 'drawing' | 'widget'
  /**
   * The page it stands on, as VitePress names the file.
   */
  page     : string
  /**
   * Whether it sets the region's table folded shut beneath it, whose line the
   * stamp then stands at the end of.
   */
  valued   : boolean
  /**
   * Whether it takes its section's own words in, which the sandbox draws it
   * without.
   */
  wraps    : boolean
  /**
   * The id of the heading the visual stands under, which a link to it on its
   * page names, absent where it stands under none.
   */
  anchor?  : string
  /**
   * What the visual is of where one drawing stands in several sections, as a
   * table's plate does, as its placement names it.
   */
  of?      : string
  /**
   * The words of the heading it stands under.
   */
  section? : string
}

/**
 * Every file `docs:render` writes from a table the package ships, under the
 * name a visual's data names it by.
 */
export const DATA: Readonly<Record<Datum, Lineal>> = lineage
/**
 * The most points one series of a visual's data may hold, two for each pixel
 * column of the plate drawn at twice its width.
 */
export const POINTS = 2 * 2 * PLATE.width

/**
 * The most points one series of `value` holds, meaning the length of the
 * longest array anywhere in it, whether a column of values, a list of rows, or
 * the coordinates of a line.
 */
export function pointsOf(value: unknown): number {
  if (Array.isArray(value)) return Math.max(value.length, ...value.map(pointsOf))
  return typeof value === 'object' && value !== null ? Math.max(0, ...Object.values(value).map(pointsOf)) : 0
}

/**
 * The visuals that read data, in the order a reader meets them on the site,
 * which is the sandbox's view of every visual the build places.
 *
 * Args:
 *   visuals: Every visual the build places.
 */
export const readingData = (visuals: readonly Visual[]): Visual[] =>
  visuals.filter(visual => visual.data.length > 0)
