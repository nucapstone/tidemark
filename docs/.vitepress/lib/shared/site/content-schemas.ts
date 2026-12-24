import type { Kind } from '../data/credits.ts'
import type { Tar } from '../data/unpack.ts'
import type { Plates } from '../front/plate/schemas.ts'
import type { Glyphs } from '../front/team/schemas.ts'

/**
 * One word the site explains the first time a page uses it, so a reader meets
 * the vocabulary without leaving the sentence they are in.
 */
export interface Entry {
  definition: string
  aliases?: readonly string[]
  href?: string
  /**
   * The body that defines the word or operates the thing it names, for a term
   * the project did not coin, with the words the link reads under.
   */
  source?: { said: string; url: string }
}

/**
 * Which drawing sits inside a page, at the end of the section headed `after`,
 * or of the page's title section where no `after` names one, right beneath
 * that heading where it `opens` the section, or around that
 * section's own words where it `wraps` them, so the drawing lays those words
 * out beside itself. Where the section also embeds the committed
 * drawing the widget opens on, `rests` names it, and the renderer sets the
 * widget in that image's place, since the widget draws it. `of` names what the
 * drawing is of, where one drawing stands in several sections, as a table's
 * plate does.
 */
interface Headed {
  draw: Opening
  after?: string
  defers?: never
  of?: string
  opens?: boolean
  region?: never
  rests?: string
  wraps?: boolean
}

/**
 * What the Data overview's figure of a fresh clone reads from the
 * repository as the site builds, meaning the commands for each kind of data
 * and each service, under the name each is filed by, as the site renders a
 * code block, and the tars the release unpacks into the clone, which the
 * configuration sets on the overview's frontmatter under `CLONE_KEY`.
 */
export interface Cloned {
  blocks: Readonly<Record<string, string>>
  tars: readonly Tar[]
}

/**
 * One source of the data as the Credits of the Data overview set it out,
 * meaning its key in `references.bib`, the kind of data it gives, its short name
 * and the year of its citation, the words of its citation ahead of the link
 * closing it, rendered as the site renders a page, and the address that link
 * opens.
 */
export interface Credit {
  citation: string
  key: string
  kind: Kind
  link: string
  short: string
  year: string
}

/**
 * What the Credits of the Data overview read from the repository as the site
 * builds, meaning each kind of data in the order the widget sets them out,
 * the badge of each source whose license requires a visible credit, and every
 * other source under its key, which the configuration sets on the overview's
 * frontmatter under `CREDITS_KEY`.
 */
export interface Credited {
  kinds: readonly Kind[]
  seals: readonly Sealed[]
  sources: readonly Credit[]
}

/**
 * What the front page's own sections read from the repository as the site
 * builds, meaning the address the site publishes at, the glyph of each service
 * a teammate's marks link to, and the plate of each section First Soundings
 * stands on its staff, which the configuration sets on the page's frontmatter
 * under `FRONT_KEY`.
 */
export interface Front {
  address: string
  glyphs: Glyphs
  plates: Plates
}

/**
 * Every module of the site and of the talks that imports a piece of the kit
 * through one of its entries, under the piece's key, each as its path under
 * `docs/`, which the configuration sets on the catalog page's frontmatter
 * under `KIT_KEY`.
 */
export type Readers = Readonly<Record<string, readonly string[]>>

export type Opening = (typeof OPENINGS)[number]

/**
 * Where a drawing sits inside a page, beside a section or over a region.
 */
export type Placement = Headed | Regioned

/**
 * Which drawing stands over a region `docs:render` writes into a page, named
 * as its markers name it, as `identity-palette` is. The drawing always wraps
 * the region, so the table the page keeps for GitHub is what it holds. Where
 * the page also embeds the committed drawing the widget opens on, `rests`
 * names it, and the renderer drops that image, since the widget draws it.
 * Where `defers` is set, the page's module leaves the region out, and the
 * widget fetches its markup once a reader reaches for it.
 */
interface Regioned {
  draw: Opening
  region: string
  after?: never
  defers?: true
  of?: never
  opens?: never
  rests?: string
  wraps?: never
}

/**
 * One source whose license requires a visible credit, as its badge sets it
 * out, meaning its key and short name, the producers and the license its
 * seal's rim reads `over` the top and `under` the foot beside the year, and
 * its record: the data's title linked to its DOI where it has one or else to
 * its address, the producers, the publisher, the license linked to its
 * `terms` with its version where it carries one, the `term` requiring the
 * credit, and what Tidemark `changed`, rendered as the site renders a page.
 */
export interface Sealed extends Pick<Credit, 'key' | 'link' | 'short' | 'year'> {
  changed: string
  creators: string
  doi: string | null
  license: string
  over: string
  publisher: string
  term: string
  terms: string
  title: string
  under: string
  version: string | null
}

/**
 * One error source as the rail beneath its page names it. `file` is the page as
 * VitePress names it and `page` the route a link reads, and `number` is the one
 * the drawing prints on that source's pip.
 */
export interface Source {
  file: string
  number: number
  page: string
  says: string
  title: string
}

export const CLONE_KEY = 'clone' satisfies Opening
/**
 * The frontmatter a page closing on a drawing carries the drawing's name under.
 */
export const CLOSING_KEY = 'closing'
export const CREDITS_KEY = 'credits' satisfies Opening
/**
 * The attribute naming where the site serves a region a page defers, on the
 * empty block standing in its place.
 */
export const DEFERS = 'data-deferred'
export const FRONT_KEY = 'front'
export const KIT_KEY = 'kit' satisfies Opening
export const OPENINGS = [
  'two-ways',
  'identity',
  'coast',
  'graph',
  'sources',
  'first-soundings',
  'pier',
  'team',
  'cadence',
  'anchors',
  'palette',
  'roles',
  'series',
  'faces',
  'emblems',
  'title',
  'ring',
  'calendar',
  'command-line',
  'lanes',
  'promises',
  'cycle',
  'catalog',
  'clone',
  'keyed',
  'flags',
  'establish',
  'install',
  'kit',
  'offset',
  'pairing',
  'pass',
  'plate',
  'rail',
  'residuals',
  'sandbox',
  'tides',
  'averaging',
  'four-sources',
  'swath',
  'lattice',
  'wrong-height',
  'sound',
  'throttle',
  'window',
  'passes-kept',
  'held',
  'recompute',
  'credits',
  'traced',
  'telescope',
  'crossing',
  'spreads',
  'compared',
  'causes',
  'brook',
  'filter',
  'jumps',
  'pass-lanes',
  'cycle-slots',
  'looks-kept',
  'spread-rings',
  'tide-short',
  'tide-gaps',
  'tide-check',
  'ridges',
  'transfers',
  'walkthrough',
  'portland-passes',
  'corrections',
  'two-datums',
  'pass-climb',
  'talk'
] as const
/**
 * The drawing the front page opens on beneath its title.
 */
export const HERO = 'two-ways' satisfies Opening
/**
 * The drawing the sandbox page closes on, the cabinet of every visual that
 * reads data, which is itself none of them.
 */
export const SANDBOX = 'sandbox' satisfies Opening
/**
 * The frontmatter the Reproduce overview carries what its replay unpacks into
 * the clone under, the same record the Data overview's figure reads.
 */
export const WALKTHROUGH_KEY = 'walkthrough' satisfies Opening
