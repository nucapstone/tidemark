import path from 'node:path'

import { describe, expect } from 'vitest'

import { buildNav, buildSidebar } from '../../lib/config/navigation.ts'
import { SECTIONS }               from '../../lib/shared/registries.ts'
import { test }                   from '../common/checkout.ts'

describe('buildNav', () => {
  test('links each registered section and marks it active only beneath its own route', () => {
    expect(buildNav()).toStrictEqual(SECTIONS.map(({ label, slug }) =>
      ({ activeMatch: `^/${slug}/`, link: `/${slug}/`, text: label })))
  })
})

describe('buildSidebar', () => {
  test('keys one group per section, its overview leading the pages it holds', ({ checkout }) => {
    const { root } = checkout({
      'docs/pages/sources/index.md'    : '# Sources\n',
      'docs/pages/sources/stations.md' : '# Where the Data Comes From\n'
    })
    expect(buildSidebar(path.join(root, 'docs', 'pages'), [{ label: 'Sources', slug: 'sources' }])).toStrictEqual({
      '/sources/': {
        base  : '/sources/',
        items : [{
          items : [
            { link: '/',        text: 'Overview'                  },
            { link: 'stations', text: 'Where the Data Comes From' }
          ],
          text  : 'Sources'
        }]
      }
    })
  })
})
