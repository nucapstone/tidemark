import path from 'node:path'

import { createMarkdownRenderer } from 'vitepress'
import { describe, expect }       from 'vitest'

import { contentPages } from '../../lib/shared/content-page.ts'
import { docsDir }      from '../../lib/shared/paths.ts'
import { test }         from '../common/checkout.ts'

const md = await createMarkdownRenderer(docsDir(import.meta.url))

describe('contentPages', () => {
  test('lists a directory\'s pages by name, titled by first heading, past its overview', ({ checkout }) => {
    const { root } = checkout({
      'docs/pages/sources/index.md'    : '# Sources\n',
      'docs/pages/sources/notes.txt'   : 'not a page\n',
      'docs/pages/sources/stations.md' : 'Front matter of no kind.\n\n# Where the Data Comes From\n\n## The Services\n',
      'docs/pages/sources/gauges.md'   : '#  The Gauge Records  \n'
    })
    expect(contentPages(path.join(root, 'docs', 'pages', 'sources'), md)).toStrictEqual([
      { slug: 'gauges',   title: 'The Gauge Records'         },
      { slug: 'stations', title: 'Where the Data Comes From' }
    ])
  })

  test('leads with the slugs it is given, then falls back to name order', ({ checkout }) => {
    const { root } = checkout({
      'docs/pages/sources/alpha.md' : '# Alpha\n',
      'docs/pages/sources/beta.md'  : '# Beta\n',
      'docs/pages/sources/gamma.md' : '# Gamma\n'
    })
    const listed = contentPages(path.join(root, 'docs', 'pages', 'sources'), md, ['gamma', 'beta'])
    expect(listed.map(page => page.slug)).toStrictEqual(['gamma', 'beta', 'alpha'])
  })

  test('names the page that carries no first-level heading', ({ checkout }) => {
    const { root } = checkout({ 'docs/pages/sources/untitled.md': '## Only a Second Level\n' })
    expect(() => contentPages(path.join(root, 'docs', 'pages', 'sources'), md))
      .toThrow(/untitled\.md carries no first-level heading/u)
  })
})
