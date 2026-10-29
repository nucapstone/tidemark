import { ENTRIES, KEYS, PACKAGE, PIECES } from '@tidemark/kit/pieces'

/**
 * One piece of the kit as the catalog walks it, beside the entry it is
 * reached through.
 */
export type Walked = (typeof PIECES)[number]

export { ENTRIES, KEYS, PIECES }

export const pieceOf = (key: string): Walked => PIECES.find(piece => piece.key === key)!

/**
 * Each file a piece is written in, as its path under the repository's root,
 * which the include the catalog page writes for it names.
 */
export const pathsOf = (piece: Walked): string[] => piece.sources.map(source => `docs/kit/${piece.entry}/${source}`)

/**
 * The line a widget writes to take up every export of `piece`, its names in
 * the order an import block sorts them.
 */
export const lineOf = (piece: Walked): string =>
  `import { ${piece.exports.toSorted().join(', ')} } from '${PACKAGE}/${piece.entry}'`
