import type { MarkdownRenderer }           from 'vitepress'
import { beforeAll, describe, expect, it } from 'vitest'

import { ParsedPage, sectionOpenings } from '../../../docs/.vitepress/lib/config/reading.ts'
import { markdownRules }               from '../../../docs/.vitepress/lib/markdown/rules.ts'
import { pagesDir }                    from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { PAGES }                       from '../common/site/pages.ts'
import { SIDEBAR }                     from '../common/site/sidebar.ts'
import { renderer }                    from '../common/site/renderer.ts'

/**
 * A page holding a cited and linked opening, headings, a code block, a table,
 * a list, and a drawing, read as the methods section's graph page, so the
 * configuration places that page's drawings in its sections.
 */
const PAGE = [
  '# The Page',
  '',
  'Opening words that cite a study[^lichtman2025] and link [a page](../data/stations.md).',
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
  '![A drawing](../figures/measurement_sum.svg)',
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

/**
 * Whether `page` is the overview of a section whose folder holds no other page.
 */
const alone = (page: string): boolean => {
  const [folder, file] = page.split('/')
  return file === 'index.md' && PAGES.filter(other => other.startsWith(`${folder}/`)).length === 1
}

/**
 * Every page whose opening describes it, meaning each page of a section but an
 * overview standing beside other pages, and but a page a dynamic route builds,
 * which takes the description of the page it includes.
 */
const OPENED = PAGES.filter(page => /^[^/]+\/(?!index\.md$)(?![^[]*\[)/u.test(page) || alone(page))

const parsed = (text = PAGE, relativePath = 'methods/graph.md'): ParsedPage =>
  new ParsedPage(md, text, relativePath)

describe('a parsed page', () => {
  it('counts the words of its prose, headings, lists, and tables, and none of its code blocks', () => {
    const text = '# One Two\n\nthree, four’s `five`.\n\n```bash\nsix seven\n```\n\n'
               + '| eight |\n|---|\n| nine-ten |'
    expect(parsed(text, 'data/records.md').words).toBe(7)
  })

  it.each([
    { minutes: 1, rate: 238 },
    { minutes: 3, rate: 3 },
    { minutes: 2, rate: 7 }
  ])('takes $minutes minutes at $rate words a minute, and never less than one', ({ minutes, rate }) => {
    const page = parsed('# One Two\n\nthree four five six seven eight nine', 'data/records.md')
    expect(page.minutes({ rate })).toBe(minutes)
  })

  it('takes a minute to read a page holding nothing but code', () => {
    expect(parsed('```bash\ntidemark run\n```', 'data/records.md').minutes()).toBe(1)
  })
})

describe('a parsed page’s opening', () => {
  it.each([
    { opening: 'Opening words that cite a study and link a page.', text: PAGE },
    { opening: 'Tidemark asks for one height.', text: '# T\n\n***Tidemark*** asks for *one* `height`.' },
    { opening: 'Words after.', text: '# T\n\n![A drawing](../figures/measurement_sum.svg)\n\nWords after.' },
    { opening: 'Words under the release.', text: '# T\n\nas of `2.0.0`\n\nWords under the release.' },
    { opening: 'Heard as of 2.0.0.', text: '# T\n\nHeard as of `2.0.0`.' }
  ])('opens on its first paragraph’s words, with no link, citation mark, or emphasis: $opening',
    ({ opening, text }) => {
      expect(parsed(text, 'data/records.md').opening).toBe(opening)
    })

  it('stops where it holds no paragraph to open on', () => {
    expect(() => parsed('# T\n\n- a list', 'data/records.md').opening).toThrow('holds no paragraph')
  })

  it('reads the opening of every page in a section but an overview beside others, under each one’s file',
    async () => {
      const read  = await sectionOpenings(SIDEBAR, pagesDir(import.meta.url))
      expect([...read.keys()].toSorted()).toStrictEqual(OPENED.toSorted())
      expect([...read.values()]).not.toContain('')
    })
})
