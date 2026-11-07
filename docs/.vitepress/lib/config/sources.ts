import type { Source }            from '../shared/site/content-schemas.ts'
import { FOCUSES, type Focus }    from '../shared/drawing/paint.ts'
import { pageRoute, sectionPage } from '../shared/site/routes.ts'

export const ALL_SOURCES = 'errors'
const SAID: Readonly<Record<Focus, Pick<Source, 'says' | 'title'>>> = {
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
/**
 * The four sources in the order the table on The Four Error Sources numbers
 * them, so the number beside a page and the number in that table are one fact.
 */
export const SOURCES: readonly Source[] = FOCUSES.map((focus, index) => Object.assign({
  file   : sectionPage('studies', focus),
  number : index + 1,
  page   : pageRoute('studies', focus)
}, SAID[focus]))

/**
 * The sources other than the one a page takes in full, which is the rail that
 * page closes on. A page naming none of them, meaning the overview, keeps all
 * four.
 *
 * Args:
 *   page: Which page the rail is being drawn under, as VitePress names it.
 */
export const besides = (page?: string): readonly Source[] =>
  SOURCES.filter(source => source.file !== page)
