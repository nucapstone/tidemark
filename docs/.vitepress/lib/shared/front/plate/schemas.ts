import type { SectionSlug } from '../../site/registries.ts'

/**
 * One block of a page, in the order the page sets it, as the locator draws it,
 * where `size` is how many lines it runs to as the locator counts them. A
 * heading carries its words as HTML and the anchor the site gives it, and the
 * block holding the plate's own drawing is `lit`.
 */
export type Block = { size: number, lit?: boolean } & (
  { anchor: string, kind: HeadingKind, text: string } | { kind: Exclude<BlockKind, HeadingKind> }
)

/**
 * The kinds of block a page holds as the plate's locator draws it, a heading at
 * one of three levels, a paragraph, a list, a table, a code block, or a
 * drawing.
 */
type BlockKind = (typeof BLOCK_KINDS)[number]

/**
 * The levels of heading a page's blocks keep, each by its tag.
 */
export type HeadingKind = (typeof HEADING_KINDS)[number]

/**
 * Where a section's plate drawing stands on the page it is drawn from, as the
 * drawing the page names, the code block at a place in the page, or the record
 * set under a heading.
 */
export type Plated = { page: string } & ({ fence: number } | { figure: string } | { record: string })

/**
 * How the plate reads a section's pages as the site builds, where a page takes
 * a minute to read for every `rate` of its words, the opening page's first
 * lines run to about `budget` words, and a paragraph or a list counts a line
 * for every `line` words, which widens its bar in the locator's miniature. The
 * rate is the average silent reading rate of adults reading nonfiction in
 * English, 238 words a minute, which Brysbaert (2019) found across 190 studies,
 * doi 10.1016/j.jml.2019.104047.
 */
export interface Reading {
  budget : number
  line   : number
  rate   : number
}

/**
 * One page of a section as the plate names it, by its title, its address, and
 * the minutes it takes to read.
 */
export interface SectionPage {
  link    : string
  minutes : number
  title   : string
}

/**
 * What the plate shows for one section once a reader reaches it, meaning the
 * page its rung opens on with that page's first lines as HTML, the section's
 * other pages but its overview, and the page holding the plate's drawing with
 * every block of that page.
 */
export interface SectionPlate {
  held   : { blocks: readonly Block[], page: SectionPage }
  lines  : string
  opener : SectionPage
  others : readonly SectionPage[]
}

/**
 * The locator's miniature of a page, drawn in a box `width` across and `height`
 * down with `margin` kept clear at its top and its foot, where every bar starts
 * `inset` from its left. A heading is a bar `heads[level]` wide and thick,
 * which takes `step` down the page. A paragraph or a list is a bar
 * `line.height` thick, `line.least` wide and `line.grow` wider for each line it
 * runs to, up to `line.most`, which takes `line.step`. A table, a code block,
 * or a drawing is a box `boxed.width` across, `boxed.figure` deep for a drawing
 * and otherwise `boxed.least` deep and `boxed.line` deeper for each line, up to
 * `boxed.most`, which takes its depth and `boxed.gap` more.
 */
export interface Shape {
  boxed  : { figure: number, gap: number, least: number, line: number, most: number, width: number }
  heads  : Readonly<Record<HeadingKind, { height: number, step: number, width: number }>>
  height : number
  inset  : number
  line   : { grow: number, height: number, least: number, most: number, step: number }
  margin : number
  width  : number
}

export const HEADING_KINDS = ['h1', 'h2', 'h3'] as const
/**
 * Where each section's plate drawing stands on its page, which the plate's
 * locator lights and the `reference` and `reproduce` plates read their record
 * and their code block from.
 */
export const PLATES = {
  background     : { figure: 'identity', page: 'network' },
  methods        : { figure: 'graph', page: 'graph' },
  reference      : { page: 'records', record: 'CoopsStation' },
  'related-work' : { figure: 'error_sources', page: 'errors' },
  reproduce      : { fence: 0, page: 'clone' },
  sources        : { figure: 'coast', page: 'coverage' }
} as const satisfies Readonly<Record<SectionSlug, Plated>>
export const READING: Reading = { budget: 260, line: 12, rate: 238 }
export const SHAPE: Shape     = {
  boxed  : { figure: 7, gap: 2, least: 1.5, line: 0.5, most: 5, width: 26 },
  height : 100,
  inset  : 4,
  line   : { grow: 4, height: 1.4, least: 8, most: 26, step: 3 },
  margin : 3,
  width  : 34,
  heads  : {
    h1 : { height: 2.4, step: 5, width: 18 },
    h2 : { height: 1.8, step: 4.6, width: 13 },
    h3 : { height: 1.8, step: 4.6, width: 10 }
  }
}
const BLOCK_KINDS = [...HEADING_KINDS, 'fence', 'figure', 'list', 'paragraph', 'table'] as const
