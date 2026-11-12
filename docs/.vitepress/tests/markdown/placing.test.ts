import { describe, expect, it, vi } from 'vitest'

import { Deferred }                                           from '../../lib/config/deferred.ts'
import { IDENTITY, PLACED }                                   from '../../lib/config/placements.ts'
import { SCROLLED_MARK, indexed, placeFigures, scrolledMark } from '../../lib/markdown/placing.ts'
import type { Piece }                                         from '../../lib/markdown/tokens.ts'
import { FIGURE, FRONT_PAGE }                                 from '../../lib/shared/site/constants.ts'
import { DEFERS, OPENINGS, type Opening }                     from '../../lib/shared/site/content-schemas.ts'
import { sectionPage }                                        from '../../lib/shared/site/routes.ts'
import { PAGES, markdownOf }                                  from '../common/site/pages.ts'
import { renderer }                                           from '../common/site/renderer.ts'

// A region the page at `region.md` carries, which the rule places a drawing over beside the site's own pages.
const REGION     = 'identity-palette'
// A drawing standing at the end of its section and one taking its section's words in, each on a page of its own.
const closing    = { page: 'closing.md', placement: { after: 'Closing', draw: 'coast' } } as const
const wrapping   = { page: 'wrapping.md', placement: { after: 'Wrapping', draw: 'lanes', wraps: true } } as const
const deferred   = new Deferred()
const md         = await renderer(site => {
  placeFigures(site, {
    ...PLACED,
    [closing.page]  : [closing.placement],
    [wrapping.page] : [wrapping.placement],
    'fenced.md'     : [{ after: 'Install', draw: 'install', fence: 'git clone' }],
    'region.md'     : [{ draw: 'team', region: REGION }],
    'opened.md'     : [{ after: '`one.parquet`', draw: 'plate', of: 'one-parquet', opens: true }],
    'rested.md'     : [{ after: 'Orbit', draw: 'establish', rests: 'measurement_sum' }],
    'ringed.md'     : [{ draw: 'ring', region: 'sides', rests: 'network_map' }],
    'deferred.md'   : [{ defers: true, draw: 'team', region: REGION }]
  }, deferred)
})
const PLACEMENTS = Object.entries(PLACED).flatMap(([page, placed]) =>
  placed.map(placement => ({ page, placement })))

const drawnAt = (tokens: readonly Piece[], draw: Opening = closing.placement.draw): number =>
  tokens.findIndex(token => token.content.startsWith(`<${FIGURE} name="${draw}"`))

const headed = (tokens: readonly Piece[], title: string): number =>
  tokens.findIndex((token, index) => token.type === 'heading_open' && tokens[index + 1]?.content === title)

const parsed = (relativePath: string, ...titles: string[]): Piece[] =>
  md.parse(titles.map(section).join(''), { relativePath })

const section = (title: string): string => `## ${title}\n\nwhat ${title} is about\n\n`

describe('placing a drawing inside the section it belongs to', () => {
  it.each(Object.keys(PLACED))('%s is a page the site builds', named => {
    expect(PAGES).toContain(named)
  })

  it.each(PLACEMENTS)('$page names the $placement.draw drawing, which the theme draws', ({ placement }) => {
    expect(OPENINGS).toContain(placement.draw)
  })

  it.each(PLACEMENTS)('$page still has the section its $placement.draw drawing goes in',
    ({ page, placement }) => {
      expect(drawnAt(md.parse(markdownOf(page), { relativePath: page }), placement.draw)).toBeGreaterThan(-1)
    })

})

describe('where a drawing lands in its section', () => {
  it('puts the drawing at the end of the named section rather than at the head of the page', () => {
    const tokens = parsed(closing.page, 'Ahead', closing.placement.after, 'After')
    const at     = drawnAt(tokens)
    expect(tokens[at - 1]!.type).toBe('paragraph_close')
    expect(tokens[at + 2]!.content).toBe('After')
  })

  it('places it before the next heading, so it never slides into the section after', () => {
    const tokens = parsed(closing.page, closing.placement.after, 'After')
    expect(tokens[drawnAt(tokens) + 1]!.type).toBe('heading_open')
  })

  it('places it last where the section it names is the page’s own last', () => {
    const tokens = parsed(closing.page, closing.placement.after)
    expect(drawnAt(tokens)).toBe(tokens.length - 1)
  })

  it('places it ahead of the studies a page cites, which follow every section', () => {
    const tokens = md.parse(`${section(closing.placement.after)}Cited[^a].\n\n[^a]: A study.\n`, {
      relativePath: closing.page
    })
    expect(tokens[drawnAt(tokens) + 1]!.type).toBe('footnote_block_open')
  })

})

describe('two drawings in one section, and a drawing around one', () => {
  it('sets two drawings in one section one after the other, in the order the page lists them', () => {
    const page   = sectionPage('background', 'network')
    const tokens = md.parse(markdownOf(page), { relativePath: page })
    const drawn  = PLACED[page]!
      .filter(one => one.after === 'Distance and Survey')
      .map(one => drawnAt(tokens, one.draw))
    const closes = headed(tokens, 'Two Datums in Play')
    expect(drawn).toStrictEqual(drawn.toSorted((one, two) => one - two))
    expect(drawn.at(-1)).toBe(closes - 1)
  })

  it('takes the errors page’s opening words and its first table inside the four sources', () => {
    const page = md.render(markdownOf('studies/errors.md'), { relativePath: sectionPage('studies', 'errors') })
    expect(page).toMatch(new RegExp(`<${FIGURE} name="four-sources">.*<table.*</${FIGURE}>`, 'su'))
  })

  it('takes a section’s words inside a drawing that wraps them, leaving the heading outside', () => {
    const titles = [wrapping.placement.after, 'After']
    const tokens = parsed(wrapping.page, ...titles)
    const opens  = drawnAt(tokens, wrapping.placement.draw)
    const next   = titles[titles.indexOf(wrapping.placement.after) + 1]!
    expect(tokens[opens - 1]!.type).toBe('heading_close')
    expect(tokens[opens + 1]!.type).toBe('paragraph_open')
    expect(tokens[headed(tokens, next) - 1]!.content).toBe(`</${FIGURE}>\n`)
  })

  it('wraps the front page’s own sections, so a section a drawing lays out stays bare Markdown', () => {
    const wrapped = PLACED[FRONT_PAGE]!.filter(one => one.wraps).map(one => one.draw)
    expect(wrapped).toStrictEqual(['inputs', 'team'])
  })

})

describe('the identity page’s widgets', () => {
  it('sets a widget over every region the page carries, and a region under every widget', () => {
    const regions = [...markdownOf('identity/index.md').matchAll(/<!-- tidemark-identity-([a-z]+) -->/gu)]
      .map(([, name]) => name)
    expect(regions).toStrictEqual([...IDENTITY])
  })
})

describe('a drawing over a region', () => {
  const table = '| **Hex** |\n|---|\n| `#5069ad` |\n'
  const page  = `<!-- tidemark-${REGION} -->\n\n${table}\n<!-- /tidemark-${REGION} -->\n`

  it('takes the region’s table inside the drawing, leaving the markers outside it', () => {
    const tokens = md.parse(page, { relativePath: 'region.md' })
    const opens  = drawnAt(tokens, 'team')
    expect(tokens[opens - 1]!.content).toBe(`<!-- tidemark-${REGION} -->\n`)
    expect(tokens[opens + 1]!.type).toBe('table_open')
    expect(tokens.at(-2)!.content).toBe(`</${FIGURE}>\n`)
  })

  it('renders the table’s words inside the drawing, where the site’s search reads them', () => {
    const html = md.render(page, { relativePath: 'region.md' })
    expect(html.indexOf('#5069ad')).toBeGreaterThan(html.indexOf(`<${FIGURE} name="team">`))
    expect(html.indexOf('#5069ad')).toBeLessThan(html.indexOf(`</${FIGURE}>`))
  })

  it('stops the build where a page no longer has the region its drawing goes over', () => {
    expect(() => md.parse('# Renamed\n', { relativePath: 'region.md' })).toThrow(`no region named ${REGION}`)
  })

  it('leaves a region its drawing defers out of the page, naming where the site serves the region in its place', async () => {
    const held   = vi.spyOn(deferred, 'hold')
    const tokens = md.parse(page, { relativePath: 'deferred.md' })
    const opens  = drawnAt(tokens, 'team')
    const [[region, rendered]] = held.mock.calls as [[string, () => Promise<string>]]
    expect([region, tokens[opens + 1]!.content, tokens[opens + 2]!.content])
      .toStrictEqual([REGION, `<div ${DEFERS}="assets/deferred/${REGION}.html"></div>\n`, `</${FIGURE}>\n`])
    expect(await rendered()).toContain('<td><code>#5069ad</code></td>')
  })

  it('keeps a region its drawing defers in the page the site’s search renders', async () => {
    expect(await indexed(page, { cleanUrls: true, path: 'deferred.md', relativePath: 'deferred.md' }, md)).toContain('#5069ad')
  })

  it('renders nothing for the site’s search from a page its frontmatter leaves out of it', async () => {
    expect(await indexed(`---\nsearch: false\n---\n${page}`, { cleanUrls: true, path: 'deferred.md', relativePath: 'deferred.md' }, md)).toBe('')
  })
})

/**
 * The kind of each token `text` parses to on the page `relativePath`, a tag
 * the rule writes standing as its own words.
 */
const kinds = (relativePath: string, text: string): string[] =>
  md.parse(text, { relativePath }).map(token => token.type === 'html_block' ? token.content.trim() : token.type)

describe('a drawing standing in its section by what the section holds', () => {
  it('stands after the code block opening on its fence, past the list annotating the block', () => {
    const tokens = kinds('fenced.md', '## Install\n\n```bash\ngit clone x\n```\n\n1. One note\n\nAfter it.\n')
    expect(tokens.indexOf(`<${FIGURE} name="install" />`)).toBe(tokens.indexOf('ordered_list_close') + 1)
  })

  it('stands right after a code block that no list annotates', () => {
    const tokens = kinds('fenced.md', '## Install\n\n```bash\ngit clone x\n```\n\nAfter it.\n')
    expect(tokens[tokens.indexOf('fence') + 1]).toBe(`<${FIGURE} name="install" />`)
  })

  it('stops the build where its section holds no code block opening on its fence', () => {
    expect(() => md.parse('## Install\n\n```bash\nmise install\n```\n', { relativePath: 'fenced.md' }))
      .toThrow('no code block opening on git clone')
  })

  it('takes no code block from a later section', () => {
    expect(() => md.parse('## Install\n\nNone.\n\n## Later\n\n```bash\ngit clone x\n```\n', { relativePath: 'fenced.md' }))
      .toThrow('no code block opening on git clone')
  })

  it('stands where its section embedded the frame it opens on, dropping that frame’s paragraph', () => {
    const text = '## Orbit\n\nBefore it.\n\n![The sum](../figures/measurement_sum.svg)\n\nAfter it.\n'
    expect(md.render(text, { relativePath: 'rested.md' }).split('</h2>\n')[1])
      .toBe(`<p>Before it.</p>\n<${FIGURE} name="establish" />\n<p>After it.</p>\n`)
  })

  it('drops the frame a region’s drawing opens on wherever the page embeds it, keeping the words around', () => {
    const text = 'Before it.\n\n![The network](../figures/network_map.svg)\n\nAfter it.\n\n'
               + '<!-- tidemark-sides -->\n\nA table.\n\n<!-- /tidemark-sides -->\n'
    expect(kinds('ringed.md', text).filter(kind => kind.startsWith('para'))).toHaveLength(6)
    expect(md.render(text, { relativePath: 'ringed.md' })).not.toContain('network_map')
  })

  it.for([
    ['rested.md', '## Orbit\n\n', 'measurement_sum', '<TidemarkFigure name="establish" />\n'],
    ['ringed.md', '', 'network_map', '</TidemarkFigure>\n']
  ] as const)('on %s, carries the caption beneath the frame %s opens on to stand under it', ([page, head, drawing, closed]) => {
    const caption = `<!-- tidemark-caption-${drawing} -->\n\nData from\n\n- A\n\n<!-- /tidemark-caption-${drawing} -->\n`
    const text    = `${head}![A frame](../figures/${drawing}.svg)\n\n${caption}\n<!-- tidemark-sides -->\n\nA table.\n\n`
                  + '<!-- /tidemark-sides -->\n\nAfter it.\n'
    const html    = md.render(text, { relativePath: page })
    expect(html.slice(html.indexOf(closed) + closed.length))
      .toMatch(new RegExp(`^<!-- tidemark-caption-${drawing} -->\\n<p>Data from</p>\\n<ul>`, 'u'))
  })
})

describe('a drawing opening its section', () => {
  it('stands right beneath the heading, naming what it is of', () => {
    expect(md.render('### `one.parquet`\n\nIts words.\n', { relativePath: 'opened.md' }).split('</h3>\n')[1])
      .toBe(`<${FIGURE} name="plate" of="one-parquet" />\n<p>Its words.</p>\n`)
  })

  it.each(PLACEMENTS.filter(({ placement }) => placement.draw === 'plate'))('$page opens the section of $placement.of on its plate', ({ placement }) => {
    expect(placement.opens).toBe(true)
  })
})

describe('the rule placing each drawing', () => {
  it('leaves a page that names no drawing exactly as the renderer handed it over', () => {
    expect(drawnAt(parsed('reproduce/gates.md', closing.placement.after))).toBe(-1)
  })

  it('stops the build where a page no longer has the section its drawing goes in', () => {
    expect(() => parsed(closing.page, 'Renamed Since')).toThrow(closing.placement.after)
  })
})

const scrolled = await renderer(scrolledMark)
const TABLE    = '| **Gauge** | **Passes** |\n|---|---|\n| Portland | 162 |'

describe('setting a table in a block that scrolls', () => {
  it('opens the block before the table and closes it after', () => {
    const html = scrolled.render(TABLE)

    expect(html.startsWith(`<div class="${SCROLLED_MARK}"><table`)).toBe(true)
    expect(html.trimEnd().endsWith('</table>\n</div>')).toBe(true)
  })

  it('sets each of two tables in a block of its own', () => {
    expect(scrolled.render(`${TABLE}\n\nBetween them.\n\n${TABLE}`).split(`<div class="${SCROLLED_MARK}">`)).toHaveLength(3)
  })

  it('leaves a page with no table as written', () => {
    expect(scrolled.render('No table here.')).toBe('<p>No table here.</p>\n')
  })

  it('wraps the opening tag a rule before it already writes', async () => {
    const tabbed = await renderer(site => {
      site.renderer.rules.table_open = () => '<table tabindex="0">\n'
      scrolledMark(site)
    })

    expect(tabbed.render(TABLE).startsWith(`<div class="${SCROLLED_MARK}"><table tabindex="0">`)).toBe(true)
  })
})
