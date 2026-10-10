import { describe, expect, it } from 'vitest'

import { FRONT_CARD, type Named, named } from '../../../lib/shared/preview/naming.ts'
import { Previewed }                     from '../../../lib/shared/preview/preview.ts'
import { SECTIONS }                      from '../../../lib/shared/site/registries.ts'
import { SOURCES }                       from '../../common/preview.ts'

/**
 * The card the page built from `relativePath` names, wherever it is met at its
 * own address.
 */
const namedAt = (relativePath: string, title = 'T'): Named =>
  named({ isNotFound: false, relativePath, title })

describe('naming a page’s card', () => {
  it.each([
    { address: '',                 card: FRONT_CARD,             file: 'index.md'            },
    { address: 'sources/',         card: 'sources/index.png',    file: 'sources/index.md'    },
    { address: 'sources/stations', card: 'sources/stations.png', file: 'sources/stations.md' }
  ])('names $card beside $file, served at “$address”', ({ address, card, file }) => {
    expect(namedAt(file)).toMatchObject({ address, card })
  })

  it('gives the page met at a missing address the front page’s card and no address of its own', () => {
    expect(named({ isNotFound: true, relativePath: '404.md', title: '404' }))
      .toStrictEqual({ card: FRONT_CARD, preview: new Previewed('404') })
  })

  it('draws the base card for a page outside every section', () => {
    expect(namedAt('index.md', 'Tidemark').preview).toStrictEqual(new Previewed('Tidemark'))
  })

  it('draws a page in a section on the section card, colored by the series at the section’s place', () => {
    expect(namedAt('sources/stations.md').preview)
      .toStrictEqual(new Previewed('T', SOURCES))
  })

  it('asks a section’s question on its overview alone', () => {
    expect([namedAt('sources/index.md').question, namedAt('sources/stations.md').question])
      .toStrictEqual([`${SECTIONS[1].asks}?`, undefined])
  })

  it.each(SECTIONS.map(({ slug }, index) => ({ place: index + 1, slug })))(
    'counts $slug as section $place, in the order the site registers the sections', ({ place, slug }) => {
      expect(namedAt(`${slug}/a-page.md`).preview.section).toMatchObject({ place, total: SECTIONS.length })
    })
})
