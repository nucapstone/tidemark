import favicon from '../../../../public/favicon.svg?raw'
import logo    from '../../../../assets/logo.svg?raw'
import title   from '../../../../assets/title.svg?raw'
import touch   from '../../../../assets/touch.svg?raw'

import { EMBLEMS, type EmblemPath } from '../palette.ts'

export type { EmblemPath, Side } from '../palette.ts'

/**
 * Each mark's file as the site serves it, under the path the palette files the
 * mark by.
 */
const FILES = {
  'docs/assets/logo.svg'    : logo,
  'docs/assets/title.svg'   : title,
  'docs/assets/touch.svg'   : touch,
  'docs/public/favicon.svg' : favicon
} satisfies Record<EmblemPath, string>
/**
 * Every mark, in the order the palette files them.
 */
export const PATHS = Object.keys(EMBLEMS) as EmblemPath[]
/**
 * How large each mark rests, how small and how large a reader can set it, and
 * the side that sizes it, as the palette declares each mark.
 */
export const SIZES = eachMark(path => EMBLEMS[path].size)
/**
 * Each mark's file as the address of an image, so a page sets each mark as its
 * file draws it, in the colors its own sheet gives it.
 */
export const SOURCES = eachMark(path => `data:image/svg+xml,${encodeURIComponent(FILES[path])}`)

/**
 * Something for each mark, under the path the palette files the mark by.
 */
export function eachMark<T>(of: (path: EmblemPath) => T): Record<EmblemPath, T> {
  return Object.fromEntries(PATHS.map(path => [path, of(path)])) as Record<EmblemPath, T>
}

/**
 * A mark as its file names it, as in `logo.svg`.
 */
export const named = (path: EmblemPath): string => path.slice(path.lastIndexOf('/') + 1)
