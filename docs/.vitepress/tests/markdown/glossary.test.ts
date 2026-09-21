import type { MarkdownRenderer } from 'vitepress'
import { describe, expect, it }  from 'vitest'

import { TERM_MARK, glossaryMark } from '../../lib/markdown/glossary.ts'

interface Piece {
  children? : Piece[] | null
  content   : string
  level     : number
  meta?     : Record<string, unknown>
  type      : string
}

class Mint implements Piece {
  children: Piece[] | null = null
  content = ''
  level = 0
  meta: Record<string, unknown> = {}
  type: string
  constructor(type: string) { this.type = type }
}

const text = (content: string): Piece => Object.assign(new Mint('text'), { content })

const inline = (...children: Piece[]): Piece => Object.assign(new Mint('inline'), { children })

const of = (type: string): Piece => new Mint(type)

/** The smallest renderer the rule reads, plus the one output rule it registers. */
function site(): { render: (token: Piece) => string, walk: (tokens: Piece[]) => Piece[] } {
  const rules: ((state: unknown) => boolean)[] = []
  const output: Record<string, (tokens: Piece[], index: number) => string> = {}
  const md = {
    core     : { ruler: { after: (_: string, __: string, rule: (given: unknown) => boolean) => rules.push(rule) } },
    renderer : { rules: output },
    utils    : { escapeHtml: (given: string) => given.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;') }
  }
  glossaryMark(md as unknown as MarkdownRenderer)
  return {
    render : token => Object.values(output)[0]!([token], 0),
    walk   : tokens => { const env = {}; for (const rule of rules) rule({ env, Token: Mint, tokens }); return tokens }
  }
}

const terms = (block: Piece): Piece[] =>
  (block.children ?? []).filter(child => child.type.endsWith('_term'))

describe('explaining a word', () => {
  it('marks the first time a page writes it', () => {
    const [block] = site().walk([inline(text('a tide gauge on the coast'))])
    expect(terms(block!).map(token => token.content)).toStrictEqual(['tide gauge'])
  })

  it('leaves every later use of the same entry alone, so the page reads as prose', () => {
    const [block] = site().walk([inline(text('a tide gauge, and a second tide gauge, and a gauge'))])
    expect(terms(block!)).toHaveLength(1)
  })

  it('counts an alias as the entry it belongs to rather than as a word of its own', () => {
    const [block] = site().walk([inline(text('the gauges report, so a tide gauge matters'))])
    expect(terms(block!)).toHaveLength(1)
    expect(terms(block!)[0]!.meta!.term).toBe('tide gauge')
  })

  it('keeps the page’s own spelling while naming the entry behind it', () => {
    const [block] = site().walk([inline(text('two datums'))])
    expect(terms(block!)[0]!.content).toBe('datums')
    expect(terms(block!)[0]!.meta!.term).toBe('datum')
  })

  it('lets a longer phrase win over the word sitting inside it', () => {
    const [block] = site().walk([inline(text('the water surface elevation rises'))])
    expect(terms(block!)[0]!.content).toBe('water surface elevation')
  })

})

describe('leaving a word as written', () => {
  it('leaves a word already inside a link alone, since it leads somewhere the reader chose', () => {
    const [block] = site().walk([inline(of('link_open'), text('a tide gauge'), of('link_close'))])
    expect(terms(block!)).toHaveLength(0)
  })

  it('marks again once that link has closed', () => {
    const [block] = site().walk([
      inline(of('link_open'), text('a tide gauge'), of('link_close'), text(' beside a datum'))
    ])
    expect(terms(block!)).toHaveLength(1)
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    const tokens = site().walk([of('heading_open'), inline(text('a tide gauge')), of('heading_close')])
    expect(terms(tokens[1]!)).toHaveLength(0)
  })

  it('leaves a code span alone, which is where a field name looks like a word', () => {
    const [block] = site().walk([inline(Object.assign(new Mint('code_inline'), { content: 'datum' }))])
    expect(terms(block!)).toHaveLength(0)
  })

  it('starts over on the next page, since the count is kept per page', () => {
    const one = site()
    expect(terms(one.walk([inline(text('a datum'))])[0]!)).toHaveLength(1)
    expect(terms(one.walk([inline(text('a datum'))])[0]!)).toHaveLength(1)
  })
})

describe('rendering a marked word', () => {
  it('hands the word to the component that explains it', () => {
    const { render, walk } = site()
    const [block]          = walk([inline(text('a datum'))])
    expect(render(terms(block!)[0]!)).toBe('<GlossaryTerm term="datum">datum</GlossaryTerm>')
  })

  it('escapes what it writes into the attribute and between the tags', () => {
    const { render } = site()
    const token      = Object.assign(new Mint('x'), { content: '<b>&"', meta: { term: '<b>&"' } })
    expect(render(token)).toBe('<GlossaryTerm term="&lt;b>&amp;&quot;">&lt;b>&amp;&quot;</GlossaryTerm>')
  })
})

describe('the mark itself', () => {
  it('names the class the theme paints', () => {
    expect(TERM_MARK).toBe('tm-term')
  })
})
