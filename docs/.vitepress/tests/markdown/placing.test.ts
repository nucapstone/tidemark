import { describe, expect, it, vi } from 'vitest'

import { FIGURE, PLACED }    from '../../lib/config/placements.ts'
import { placeFigures }      from '../../lib/markdown/placing.ts'
import { markdownRules }     from '../../lib/markdown/rules.ts'
import type { Piece }        from '../../lib/markdown/tokens.ts'
import { OPENINGS }          from '../../lib/shared/content-schemas.ts'
import { PAGES, markdownOf } from '../common/pages.ts'
import { renderer }          from '../common/renderer.ts'

const md                = await renderer(placeFigures)
const [page, placement] = Object.entries(PLACED)[0]!

const drawnAt = (tokens: readonly Piece[]): number =>
  tokens.findIndex(token => token.content.startsWith(`<${FIGURE}`))

const parsed = (relativePath: string, ...titles: string[]): Piece[] =>
  md.parse(titles.map(section).join(''), { relativePath })

const section = (title: string): string => `## ${title}\n\nwhat ${title} is about\n\n`

describe('placing a drawing inside the section it belongs to', () => {
  it.each(Object.keys(PLACED))('%s is a page the site builds', named => {
    expect(PAGES).toContain(named)
  })

  it.each(Object.entries(PLACED))('%s names a drawing the theme draws', (_, placed) => {
    expect(OPENINGS).toContain(placed.draw)
  })

  it.each(Object.entries(PLACED))('%s still has the section its drawing goes in', (named, placed) => {
    const tokens = md.parse(markdownOf(named), { relativePath: named })
    expect(tokens[drawnAt(tokens)]?.content).toContain(`name="${placed.draw}"`)
  })

  it('puts the drawing at the end of the named section rather than at the head of the page', () => {
    const tokens = parsed(page, 'Ahead', placement.after, 'After')
    const at     = drawnAt(tokens)
    expect(tokens[at]!.content).toContain(`name="${placement.draw}"`)
    expect(tokens[at - 1]!.type).toBe('paragraph_close')
    expect(tokens[at + 2]!.content).toBe('After')
  })

  it('places it before the next heading, so it never slides into the section after', () => {
    const tokens = parsed(page, placement.after, 'After')
    expect(tokens[drawnAt(tokens) + 1]!.type).toBe('heading_open')
  })

  it('places it last where the section it names is the page’s own last', () => {
    const tokens = parsed(page, placement.after)
    expect(drawnAt(tokens)).toBe(tokens.length - 1)
  })

  it('leaves a page that asks for no drawing exactly as the renderer handed it over', () => {
    expect(drawnAt(parsed('reproduce/clone.md', placement.after))).toBe(-1)
  })

  it('stops the build where a page no longer has the section its drawing goes in', () => {
    expect(() => parsed(page, 'Renamed Since')).toThrow(placement.after)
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
