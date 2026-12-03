import path from 'node:path'

import { describe, expect } from 'vitest'

import { contentPages } from '../../../../docs/.vitepress/lib/shared/site/content-page.ts'
import { pagesDir }     from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { test }         from '../../common/harness/checkout.ts'
import { renderer }     from '../../common/site/renderer.ts'

const HEADING = '# Where the Data Comes From\n'
const md      = await renderer()

const data = (metaUrl: string): string => path.join(pagesDir(metaUrl), 'data')

describe('contentPages', () => {
  test('lists a directory’s pages by name, titled by first heading, past its overview', ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/data/gauges.md'   : '#  The Gauge Series  \n',
      'docs/pages/data/index.md'    : '# Data\n',
      'docs/pages/data/notes.txt'   : 'not a page\n',
      'docs/pages/data/stations.md' : 'Front matter of no kind.\n\n# Where the Data Comes From\n\n'
                                       + '## The Services\n'
    })
    expect(contentPages(data(metaUrl), md)).toStrictEqual([
      { slug: 'gauges',   title: 'The Gauge Series'         },
      { slug: 'stations', title: 'Where the Data Comes From' }
    ])
  })

  test.for([
    { page: `---\n# a YAML comment\n---\n\n${HEADING}`,     says: 'frontmatter'    },
    { page: `~~~bash\n# a shell comment\n~~~\n\n${HEADING}`, says: 'a fence'        },
    { page: `<!-- # hidden -->\n\n${HEADING}`,              says: 'a comment'      },
    { page: '# Where the `Data` Comes *From* {#from}\n',    says: 'its own markup' }
  ])('titles a page by its heading alone, past $says', ({ page }, { checkout }) => {
    const { metaUrl } = checkout({ 'docs/pages/data/stations.md': page })
    expect(contentPages(data(metaUrl), md)).toStrictEqual([
      { slug: 'stations', title: 'Where the Data Comes From' }
    ])
  })

  test('leads with the slugs it is given, then falls back to name order', ({ checkout }) => {
    const { metaUrl } = checkout({
      'docs/pages/data/alpha.md' : '# Alpha\n',
      'docs/pages/data/beta.md'  : '# Beta\n',
      'docs/pages/data/gamma.md' : '# Gamma\n'
    })
    const listed = contentPages(data(metaUrl), md, ['gamma', 'beta'])
    expect(listed.map(page => page.slug)).toStrictEqual(['gamma', 'beta', 'alpha'])
  })

  test('names the page that carries no first-level heading', ({ checkout }) => {
    const { metaUrl } = checkout({ 'docs/pages/data/untitled.md': '## Only a Second Level\n' })
    expect(() => contentPages(data(metaUrl), md)).toThrow(/untitled\.md carries no first-level heading/u)
  })
})
