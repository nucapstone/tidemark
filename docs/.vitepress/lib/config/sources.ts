import { FOCUSES, type Focus } from '../shared/paint.ts'
import { pageRoute }           from '../shared/routes.ts'

/** One of the four places an error enters, and the page that takes it in full. */
export interface Source {
  page  : string
  says  : string
  title : string
}

/**
 * The four sources, keyed by the same names the drawing numbers its pips with,
 * so the number beside a page and the number on the figure are one fact rather
 * than two that can drift apart.
 */
const SAID: Readonly<Record<Focus, Omit<Source, 'page'>>> = {
  gauge: {
    says  : 'What a tide gauge itself gets wrong before anything is compared against it.',
    title : 'The Gauge’s Reading'
  },
  height: {
    says  : 'The elevation a sensor was installed at, which this project exists to recover.',
    title : 'The Sensor’s Height'
  },
  satellite: {
    says  : 'What the satellite’s own height carries before it reaches a gauge at all.',
    title : 'The Satellite’s Reading'
  },
  water: {
    says  : 'Everything the water does between the moment each instrument reads it.',
    title : 'The Moving Water'
  }
}

/** The page that sets all four sources side by side, which each source's own page is read against. */
export const ALL_SOURCES = 'errors'

/** The four in the order the drawing numbers them, each with the page it opens. */
export const SOURCES: readonly Source[] = FOCUSES.map(focus => ({
  page  : pageRoute('related-work', focus),
  says  : SAID[focus].says,
  title : SAID[focus].title
}))

/**
 * The sources other than the one a page takes in full, which is the rail that
 * page closes on. A page naming none of them, meaning the overview, keeps all
 * four.
 *
 * Args:
 *   page : Which page the rail is being drawn under.
 */
export const besides = (page?: string): readonly Source[] =>
  SOURCES.filter(source => `${source.page.slice(1)}.md` !== page)

/** Which number a source carries, which is its place in that same order. */
export const numbered = (source: Source): number => SOURCES.indexOf(source) + 1
