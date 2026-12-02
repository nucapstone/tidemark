import { describe, expect, it } from 'vitest'

import { FRONT_CARD, type Named, named } from '../../../../docs/.vitepress/lib/shared/preview/naming.ts'
import { Previewed }                     from '../../../../docs/.vitepress/lib/shared/preview/preview.ts'
import { SECTIONS }                      from '../../../../docs/.vitepress/lib/shared/site/registries.ts'
import { SECOND }                        from '../../common/preview/preview.ts'

/**
 * The card the page built from `relativePath` names, wherever it is met at its
 * own address.
 */
const namedAt = (relativePath: string, title = 'T'): Named =>
  named({ isNotFound: false, relativePath, title })

describe('naming a page’s card', () => {
  it.each([
    { address: '',                 card: FRONT_CARD,             file: 'index.md'            },
    { address: 'data/',         card: 'data/index.png',    file: 'data/index.md'    },
    { address: 'data/stations', card: 'data/stations.png', file: 'data/stations.md' }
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
    expect(namedAt('data/stations.md').preview)
      .toStrictEqual(new Previewed('T', SECOND))
  })

  it.each(SECTIONS.map(({ slug }, index) => ({ place: index + 1, slug })))(
    'counts $slug as section $place, in the order the site registers the sections', ({ place, slug }) => {
      expect((namedAt(`${slug}/a-page.md`).preview as Previewed).section).toMatchObject({ place, total: SECTIONS.length })
    })
})
