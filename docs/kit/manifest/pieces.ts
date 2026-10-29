/**
 * Every piece the kit's entries export, gathered from the declaration beside
 * each entry's code, so the catalog page, the suite, and the region of
 * `docs-site.md` that `docs:render` writes all read one record.
 */
import chrome   from '../chrome/pieces.json' with { type: 'json' }
import controls from '../controls/pieces.json' with { type: 'json' }
import drawing  from '../drawing/pieces.json' with { type: 'json' }
import motion   from '../motion/pieces.json' with { type: 'json' }

export interface Example {
  name : string
  says : string
}

export interface Piece {
  examples  : readonly Example[]
  exports   : readonly string[]
  key       : string
  machine?  : string
  name      : string
  replaces  : string
  sources   : readonly string[]
  use       : string
}

export interface Entry {
  name   : string
  pieces : readonly Piece[]
  says   : string
}

/**
 * The name the site and the talks reach the kit under, ahead of each entry's
 * own.
 */
export const PACKAGE = '@tidemark/kit'

/**
 * Each entry under the name its module path ends on, in the order the
 * catalog walks them.
 */
export const ENTRIES = { controls, chrome, motion, drawing } as const satisfies Readonly<Record<string, Entry>>

export type EntryKey = keyof typeof ENTRIES

/**
 * Every entry's key, the name its module path ends on, in the order the
 * catalog walks them.
 */
export const KEYS = Object.keys(ENTRIES) as EntryKey[]

/**
 * Every piece of the kit beside the entry it is reached through, entry by
 * entry in the order the catalog walks them.
 */
export const PIECES: readonly (Piece & { entry: EntryKey })[] = KEYS.flatMap(entry => ENTRIES[entry].pieces.map(piece => Object.assign({ entry }, piece)))
