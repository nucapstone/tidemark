/**
 * One word the site explains the first time a page uses it, so a reader meets
 * the vocabulary without leaving the sentence they are in.
 */
export interface Entry {
  definition : string
  aliases?   : readonly string[]
  href?      : string
  /**
   * The body that defines the word or operates the thing it names, for a term
   * the project did not coin, with the words the link reads under.
   */
  source?: { said: string, url: string }
}

/**
 * A fenced block as a page writes it, in the language its fence names and one
 * command per line.
 */
export interface Fence {
  lang  : string
  lines : readonly string[]
}

/**
 * What the front page's own sections read from the repository as the site
 * builds, meaning the address the site publishes at, the authors, and the
 * fenced block the Reproduce section opens on, which the configuration sets on
 * the page's frontmatter under `FRONT_KEY`.
 */
export interface Front {
  address : string
  authors : readonly string[]
  setup   : Fence
}

export type Opening = (typeof OPENINGS)[number]

/**
 * Which drawing sits inside a page, at the end of the section headed `after`,
 * or around that section's own words where it `wraps` them, so the drawing
 * lays those words out beside itself.
 */
export interface Placement {
  after  : string
  draw   : Opening
  wraps? : boolean
}

/**
 * One error source as the rail beneath its page names it. `file` is the page as
 * VitePress names it and `page` the route a link reads, and `number` is the one
 * the drawing prints on that source's pip.
 */
export interface Source {
  file   : string
  number : number
  page   : string
  says   : string
  title  : string
}

export const FRONT_KEY = 'front'
export const OPENINGS  = [
  'two-ways', 'identity', 'coast', 'graph', 'sources', 'reading-order', 'inputs', 'team', 'cadence', 'anchors'
] as const
