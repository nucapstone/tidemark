import { describe, expect, it, vi } from 'vitest'

import { FIGURE, IDENTITY, PLACED } from '../../lib/config/placements.ts'
import { placeFigures }             from '../../lib/markdown/placing.ts'
import { markdownRules }            from '../../lib/markdown/rules.ts'
import type { Piece }               from '../../lib/markdown/tokens.ts'
import { OPENINGS }                 from '../../lib/shared/site/content-schemas.ts'
import { FRONT_PAGE }               from '../../lib/shared/site/constants.ts'
import { sectionPage }              from '../../lib/shared/site/routes.ts'
import { PAGES, markdownOf }        from '../common/pages.ts'
import { renderer }                 from '../common/renderer.ts'

// A region the page at `region.md` carries, which the rule places a drawing over beside the site's own pages.
const REGION     = 'identity-palette'
const md         = await renderer(site => {
  placeFigures(site, { ...PLACED, 'region.md': [{ draw: 'team', region: REGION }] })
})
const PLACEMENTS = Object.entries(PLACED).flatMap(([page, placed]) =>
  placed.map(placement => ({ page, placement })))
// Every drawing placed beside a section, where the section's heading is what the rule reads.
const HEADED   = PLACEMENTS.flatMap(({ page, placement }) => placement.after === undefined ? [] : [{
  page,
  placement: { ...placement, after: placement.after }
}])
const closing  = HEADED.find(one => !one.placement.wraps)!
const wrapping = HEADED.find(one => one.placement.wraps)!

const drawnAt = (tokens: readonly Piece[], draw = closing.placement.draw): number =>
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

  it('takes a section’s words inside a drawing that wraps them, leaving the heading outside', () => {
    const titles = [...HEADED.filter(one => one.page === wrapping.page).map(one => one.placement.after), 'After']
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
    const regions = [...markdownOf('reference/identity.md').matchAll(/<!-- tidemark-identity-([a-z]+) -->/gu)]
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
})

describe('the rule placing each drawing', () => {
  it('leaves a page that names no drawing exactly as the renderer handed it over', () => {
    expect(drawnAt(parsed('reproduce/clone.md', closing.placement.after))).toBe(-1)
  })

  it('stops the build where a page no longer has the section its drawing goes in', () => {
    expect(() => parsed(closing.page, 'Renamed Since')).toThrow(closing.placement.after)
  })

  it('runs after the rules that mark a word, so a heading is one by the time it reads it', async () => {
    const site  = await renderer()
    const after = vi.spyOn(site.core.ruler, 'after')
    const push  = vi.spyOn(site.core.ruler, 'push')
    markdownRules(site)
    const marked = Math.max(...after.mock.invocationCallOrder)
    expect(push.mock.calls.at(-1)![0]).toBe('tidemark-figures')
    expect(push.mock.invocationCallOrder.at(-1)).toBeGreaterThan(marked)
  })
})
