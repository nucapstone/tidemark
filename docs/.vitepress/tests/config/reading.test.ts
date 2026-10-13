import type { MarkdownRenderer }           from 'vitepress'
import { beforeAll, describe, expect, it } from 'vitest'

import { ParsedPage, sectionOpenings } from '../../lib/config/reading.ts'
import { markdownRules }               from '../../lib/markdown/rules.ts'
import { READING }                     from '../../lib/shared/front/plate/schemas.ts'
import { pagesDir }                    from '../../lib/shared/site/paths.ts'
import { PAGES, SIDEBAR }              from '../common/pages.ts'
import { renderer }                    from '../common/renderer.ts'

/**
 * A page holding every kind of block the locator draws, read as the methods
 * section's graph page, so the configuration places that page's drawing at the
 * end of its section `Declaring a Step`, ahead of the next heading, and the
 * promises drawing at the end of its section `Checking Each Table`.
 */
const PAGE = [
  '# The Page',
  '',
  'Opening words that cite a study[^lichtman2025] and link [a page](../sources/stations.md).',
  '',
  '## Declaring a Step',
  '',
  'Words before the drawing.',
  '',
  '```bash',
  'tidemark run',
  'tidemark run targets',
  '```',
  '',
  '### `CoopsStation`',
  '',
  '| **Field** | **Holds** |',
  '|---|---|',
  '| `latitude` | number |',
  '| `longitude` | number |',
  '',
  '- one listed item',
  '- another listed item',
  '',
  '![A drawing](../figures/error_sources.svg)',
  '',
  '#### Too Deep a Heading',
  '',
  '## Checking Each Table',
  '',
  'Words before the promises.',
  '',
  '[^lichtman2025]: The study.'
].join('\n')

let md: MarkdownRenderer
beforeAll(async () => { md = await renderer(markdownRules) })

const parsed = (text = PAGE, relativePath = 'methods/graph.md'): ParsedPage =>
  new ParsedPage(md, text, relativePath)

describe('a parsed page', () => {
  it('counts the words of its prose, headings, lists, and tables, and none of its code blocks', () => {
    const text = '# One Two\n\nthree, four’s `five`.\n\n```bash\nsix seven\n```\n\n'
               + '| eight |\n|---|\n| nine-ten |'
    expect(parsed(text, 'sources/stations.md').words).toBe(7)
  })

  it.each([
    { minutes: 1, rate: 238 },
    { minutes: 3, rate: 3 },
    { minutes: 2, rate: 7 }
  ])('takes $minutes minutes at $rate words a minute, and never less than one', ({ minutes, rate }) => {
    const page = parsed('# One Two\n\nthree four five six seven eight nine', 'sources/stations.md')
    expect(page.minutes({ ...READING, rate })).toBe(minutes)
  })

  it('takes a minute to read a page holding nothing but code', () => {
    expect(parsed('```bash\ntidemark run\n```', 'sources/stations.md').minutes()).toBe(1)
  })

  it('lists each block in the page’s order, leaving out a heading deeper than three levels', () => {
    expect(parsed().blocks({ fence: 0, page: 'graph' }).map(block => block.kind)).toStrictEqual([
      'h1', 'paragraph', 'h2', 'paragraph', 'fence', 'figure', 'h3', 'table', 'list', 'figure', 'h2',
      'paragraph', 'figure'
    ])
  })

  it('names each heading by its words and the anchor the site gives it, without its anchor’s mark', () => {
    expect(parsed().blocks({ fence: 0, page: 'graph' }).filter(block => 'anchor' in block)
      .map(block => [block.anchor, block.text])).toStrictEqual([
      ['the-page', 'The Page'],
      ['declaring-a-step', 'Declaring a Step'],
      ['coopsstation', '<code>CoopsStation</code>'],
      ['checking-each-table', 'Checking Each Table']
    ])
  })

  it('sizes a run of words and a code block by their lines, and a table by its rows with its head', () => {
    expect(parsed().blocks({ fence: 0, page: 'graph' }, { ...READING, line: 2 }).map(block => block.size))
      .toStrictEqual([1, 5, 1, 2, 2, 1, 1, 3, 3, 1, 1, 2, 1])
  })

  it('counts each code block at the top of the page, fenced or indented, and none nested in a list', () => {
    const text = '- A step\n\n  ```bash\n  nested\n  ```\n\n```bash\nfenced\n```\n\nWords.\n\n    indented\n'
    expect(parsed(text, 'reproduce/clone.md').fences.map(token => token.content))
      .toStrictEqual(['fenced\n', 'indented\n'])
  })
})

describe('a parsed page’s opening', () => {
  it.each([
    { opening: 'Opening words that cite a study and link a page.', text: PAGE },
    { opening: 'Tidemark asks for one height.', text: '# T\n\n***Tidemark*** asks for *one* `height`.' },
    { opening: 'Words after.', text: '# T\n\n![A drawing](../figures/error_sources.svg)\n\nWords after.' }
  ])('opens on its first paragraph’s words, with no link, citation mark, or emphasis: $opening',
    ({ opening, text }) => {
      expect(parsed(text, 'sources/stations.md').opening).toBe(opening)
    })

  it('stops where it holds no paragraph to open on', () => {
    expect(() => parsed('# T\n\n- a list', 'sources/stations.md').opening).toThrow('holds no paragraph')
  })

  it('reads the opening of every page in a section but its overview, under the file each is built from',
    async () => {
      const read  = await sectionOpenings(SIDEBAR, pagesDir(import.meta.url))
      const pages = PAGES.filter(page => /^[^/]+\/(?!index\.md$)/u.test(page))
      expect([...read.keys()].toSorted()).toStrictEqual(pages.toSorted())
      expect([...read.values()]).not.toContain('')
    })
})

describe('where the plate’s drawing stands on a parsed page', () => {
  it.each([
    { kind: 'fence',  plated: { fence: 0, page: 'graph' }                },
    { kind: 'table',  plated: { page: 'records', record: 'CoopsStation' } },
    { kind: 'figure', plated: { figure: 'error_sources', page: 'errors' } },
    { kind: 'figure', plated: { figure: 'graph', page: 'graph' }         }
  ])('lights the one $kind standing where the plate’s drawing stands', ({ kind, plated }) => {
    const lit = parsed().blocks(plated).filter(block => block.lit)
    expect(lit.map(block => block.kind)).toStrictEqual([kind])
  })

  it.each([
    { fence: 1, page: 'graph' },
    { figure: 'coast', page: 'coverage' },
    { page: 'records', record: 'ErddapCatalog' }
  ])('stops where no block stands where the plate’s drawing should, %o', plated => {
    expect(() => parsed().blocks(plated)).toThrow('holds no block where')
  })

  it('lights the plate’s code block by its place at the top of the page, passing over one nested', () => {
    const text = '- A step\n\n  ```bash\n  nested\n  ```\n\n```bash\nfenced\n```'
    expect(parsed(text, 'reproduce/clone.md').blocks({ fence: 0, page: 'clone' })
      .map(block => [block.kind, Boolean(block.lit)])).toStrictEqual([['list', false], ['fence', true]])
  })

  it('lights only the first table under the record’s heading', () => {
    const text = '# T\n\n### `CoopsStation`\n\n| a |\n|---|\n| b |\n\n| c |\n|---|\n| d |'
    expect(parsed(text, 'sources/stations.md').blocks({ page: 'records', record: 'CoopsStation' })
      .map(block => Boolean(block.lit))).toStrictEqual([false, false, true, false])
  })
})

describe('a parsed page’s first lines', () => {
  it('sets its first lines as the site renders them, with no citation mark and no link of their own', () => {
    const ample = { ...READING, budget: 100 }
    expect(parsed().lines(ample)).toBe('<p>Opening words that cite a study and link a page.</p>'
      + '<p class="tm-caps">Declaring a Step</p><p>Words before the drawing.</p>'
      + '<p class="tm-caps"><code>CoopsStation</code></p>'
      + '<p class="tm-caps">Checking Each Table</p><p>Words before the promises.</p>')
  })

  it('stops its first lines at the paragraph that reaches the words it is given', () => {
    const short = { ...READING, budget: 5 }
    expect(parsed().lines(short)).toBe('<p>Opening words that cite a study and link a page.</p>')
  })
})
