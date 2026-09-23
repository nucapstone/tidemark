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

export type Opening = (typeof OPENINGS)[number]

/**
 * Which drawing sits inside a page, at the end of the section headed `after`.
 */
export interface Placement {
  after : string
  draw  : Opening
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

export const OPENINGS = ['two-ways', 'identity', 'coast', 'graph', 'sources'] as const
