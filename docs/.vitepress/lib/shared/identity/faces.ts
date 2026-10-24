import source from '../../rendered/faces.json' with { type: 'json' }

/**
 * One face the site sets, as `Faces` in `tidemark.identity.values` declares it
 * and `docs:render` writes it out.
 */
export interface Face {
  css       : string
  entries   : readonly string[]
  fallback  : 'mono' | 'serif'
  family    : string
  font      : string
  listing   : string
  package   : string
  preloaded : boolean
  sets      : string
  specimen  : string
}

/**
 * Each kind of text the site sets in a face of its own, meaning the numerals,
 * the words, and the titles.
 */
export type Kind = Exclude<keyof typeof source, 'order'>

/**
 * Each kind of face in the order a page sets the faces out, from the titles
 * down to the numerals, as `Faces.order` lists them.
 */
export const ORDER = source.order as readonly Kind[]
/**
 * The face KaTeX sets a formula's letters in, which every length's letter
 * takes, in a drawing, among words, and in the sum, so each one reads as the
 * same letter inside a formula.
 */
export const MATH = 'KaTeX_Math'
/**
 * The font stacks the drawings set their words in, which the site also serves
 * as `--tm-font-*`.
 */
export const FONTS = {
  mono  : 'ui-monospace, SFMono-Regular, Menlo, monospace',
  serif : 'Georgia, "Times New Roman", serif'
} as const
/**
 * The custom property each kind of face is set through, the default theme's
 * own for the words and the code, and the site's for its display face.
 */
const PROPERTIES: Readonly<Record<Kind, string>> = {
  numerals : '--vp-font-family-mono',
  text     : '--vp-font-family-base',
  title    : '--tm-font-display'
}
export const FACES = Object.fromEntries(ORDER.map(kind => [kind, source[kind] as Face])) as Record<Kind, Face>

/**
 * The name the build gives the latin file of a face's first entry, as in
 * `literata-latin-opsz-normal`, from its package and that entry.
 */
const latinOf = (face: Face): string =>
  `${face.package.split('/')[1]}-latin-${face.entries[0]!.replace(/\.css$/u, '')}-normal`

/**
 * Writes the sheet the site loads its faces through, importing each entry of
 * every face's package and setting each face on the custom property its kind
 * reads, where the face falls back on the stack of the reader's own faces
 * the drawings' sheet serves as `--tm-font-*`.
 */
export function facesCss(faces: Readonly<Record<Kind, Face>> = FACES): string {
  const imports = Object.values(faces).flatMap(face =>
    face.entries.map(entry => `@import '${face.package}/${entry}';`))
  const lines = (Object.entries(faces) as [Kind, Face][]).map(([kind, face]) =>
    `  ${PROPERTIES[kind]}: '${face.css}', var(--tm-font-${face.fallback});`)
  return `${imports.join('\n')}\n\n:root {\n${lines.join('\n')}\n}\n`
}

/**
 * A kind of face as the value a `font-family` reads, the custom property the
 * site sets that kind through, so a widget setting words in one face falls back
 * as the page does.
 */
export const familyOf = (kind: Kind): string => `var(${PROPERTIES[kind]})`

/**
 * Matches the latin file of each face a page sets above the fold, as the
 * build names it once hashed, which the head preloads.
 */
export function preloaded(faces: Readonly<Record<Kind, Face>> = FACES): RegExp {
  const named = Object.values(faces).filter(face => face.preloaded).map(latinOf)
  // An empty alternation matches every file, so a site preloading no face matches none.
  return named.length > 0 ? new RegExp(`(?:${named.join('|')})\\.[\\w-]+\\.woff2$`, 'u') : /(?!)/u
}
