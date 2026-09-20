import type { MarkdownRenderer } from 'vitepress'
import { existsSync }            from 'node:fs'
import path                      from 'node:path'
import { describe, expect, it }  from 'vitest'

import { FIGURE, PLACED }  from '../../lib/config/placements.ts'
import { OPENINGS }        from '../../lib/config/openings.ts'
import { markdownRules }   from '../../lib/markdown/rules.ts'
import { placeFigures }    from '../../lib/markdown/placing.ts'
import { pagesDir }        from '../../lib/shared/paths.ts'

const pages = pagesDir(import.meta.url)

interface Piece {
  content : string
  type    : string
}

class Mint implements Piece {
  content = ''
  type: string
  constructor(type: string) { this.type = type }
}

/** One section of a page as the renderer hands it over, which is a heading and a paragraph. */
const section = (title: string): Piece[] => [
  Object.assign(new Mint('heading_open'), { content: '' }),
  Object.assign(new Mint('inline'), { content: title }),
  Object.assign(new Mint('heading_close'), { content: '' }),
  Object.assign(new Mint('paragraph_open'), { content: '' }),
  Object.assign(new Mint('inline'), { content: `what ${title} is about` }),
  Object.assign(new Mint('paragraph_close'), { content: '' })
]

/** The rule run over one page's tokens, which hands back the tokens it left behind. */
function walked(relativePath: string, tokens: Piece[]): Piece[] {
  const rules: ((state: unknown) => boolean)[] = []
  const md = { core: { ruler: { push: (_: string, rule: (given: unknown) => boolean) => rules.push(rule) } } }
  placeFigures(md as unknown as MarkdownRenderer)
  for (const rule of rules) rule({ env: { relativePath }, Token: Mint, tokens })
  return tokens
}

/** Where in a page's tokens the drawing ended up, counted from the heading it was placed after. */
const drawnAt = (tokens: Piece[]): number =>
  tokens.findIndex(token => token.content.startsWith(`<${FIGURE}`))

const [page, placement] = Object.entries(PLACED)[0]!

describe('placing a drawing inside the section it belongs to', () => {
  it.each(Object.keys(PLACED))('%s is a page the site builds', named => {
    expect(existsSync(path.join(pages, named))).toBe(true)
  })

  it.each(Object.entries(PLACED))('%s asks for a drawing the theme knows', (_, asked) => {
    expect(OPENINGS).toContain(asked.draw)
  })

  it.each(Object.entries(PLACED))('%s still carries the section its drawing goes in', (named, asked) => {
    expect(existsSync(path.join(pages, named))).toBe(true)
    expect(walked(named, [...section('Ahead'), ...section(asked.after), ...section('After')])).toBeDefined()
  })

  it('puts the drawing at the end of the named section rather than at the head of the page', () => {
    const tokens = walked(page, [...section('Ahead'), ...section(placement.after), ...section('After')])
    expect(drawnAt(tokens)).toBe(12)
    expect(tokens[drawnAt(tokens)]!.content).toContain(`name="${placement.draw}"`)
  })

  it('places it before the next heading, so it never slides into the section after', () => {
    const tokens = walked(page, [...section(placement.after), ...section('After')])
    expect(tokens[drawnAt(tokens) + 1]!.type).toBe('heading_open')
  })

  it('places it last where the section it names is the page’s own last', () => {
    const tokens = walked(page, section(placement.after))
    expect(drawnAt(tokens)).toBe(tokens.length - 1)
  })

  it('leaves a page that asks for no drawing exactly as the renderer handed it over', () => {
    const tokens = walked('reproduce/clone.md', section(placement.after))
    expect(drawnAt(tokens)).toBe(-1)
  })

  it('stops the build where a page no longer has the section its drawing goes in', () => {
    expect(() => walked(page, section('Renamed Since'))).toThrow(placement.after)
  })

  it('runs after the rules that mark a word, so a heading is a heading by the time it reads one', () => {
    const named: string[] = []
    const ruler = {
      after : (_: string, name: string) => named.push(name),
      push  : (name: string) => named.push(name)
    }
    markdownRules({ core: { ruler }, renderer: { rules: {} } } as unknown as MarkdownRenderer)
    expect(named.at(-1)).toBe('tidemark-figures')
    expect(named).toHaveLength(3)
  })
})
