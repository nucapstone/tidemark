import { sectionPage }  from '../shared/routes.ts'
import type { Opening } from './openings.ts'

/** Where on a page a drawing sits, which is the section it belongs inside. */
export interface Placement {
  after : string
  draw  : Opening
}

/**
 * Which drawing sits inside which section of which page. A drawing goes where
 * the prose that needs it is rather than at the head of the page, so a reader
 * meets it having just read what it is for. The heading is matched on its own
 * words, so renaming a section moves its drawing with it or fails the suite.
 * Each page is named through its section's own slug, since a key that no page
 * matches would otherwise drop its drawing with nothing reported.
 */
export const PLACED: Readonly<Record<string, Placement>> = {
  [sectionPage('background', 'network')] : { after: 'Distance and Survey', draw: 'identity' },
  [sectionPage('methods', 'graph')]      : { after: 'Declaring a Step', draw: 'graph' },
  [sectionPage('sources', 'coverage')]   : { after: 'The Two Filters', draw: 'coast' }
}

/** The tag the renderer writes where a drawing goes, which the theme resolves. */
export const FIGURE = 'TidemarkFigure'
