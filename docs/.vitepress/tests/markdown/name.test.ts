import type { MarkdownRenderer } from 'vitepress'
import { describe, expect, it }  from 'vitest'

import { NAME_MARK, nameMark } from '../../lib/markdown/name.ts'
import { SITE_TITLE }          from '../../lib/shared/constants.ts'

interface Piece {
  attrs?    : [string, string][]
  children? : Piece[] | null
  content   : string
  level     : number
  type      : string
}

/** The smallest renderer the rule reads, since markdown-it reaches the site through VitePress. */
class Mint implements Piece {
  attrs: [string, string][] = []
  children: Piece[] | null = null
  content = ''
  level = 0
  type: string
  constructor(type: string) { this.type = type }
  attrSet(name: string, value: string): void { this.attrs.push([name, value]) }
}

function walked(tokens: Piece[]): Piece[] {
  const rules: ((state: unknown) => boolean)[] = []
  const md = { core: { ruler: { after: (_: string, __: string, rule: (given: unknown) => boolean) => rules.push(rule) } } }
  nameMark(md as unknown as MarkdownRenderer)
  for (const rule of rules) rule({ env: {}, Token: Mint, tokens })
  return tokens
}

const text = (content: string): Piece => Object.assign(new Mint('text'), { content })

const inline = (...children: Piece[]): Piece => Object.assign(new Mint('inline'), { children })

const opened = (children: Piece[]): Piece[] =>
  children.filter(child => child.type === 'span_open')

describe('painting the project name', () => {
  it('wraps each mention a page makes in its own prose', () => {
    const [block] = walked([inline(text(`So ${SITE_TITLE} compares them, and ${SITE_TITLE} reports.`))])
    expect(opened(block!.children!)).toHaveLength(2)
  })

  it('names the class the theme paints', () => {
    const [block] = walked([inline(text(SITE_TITLE))])
    expect((opened(block!.children!)[0] as Mint).attrs).toStrictEqual([['class', NAME_MARK]])
  })

  it('closes every span it opens, so the renderer never sees raw markup', () => {
    const [block] = walked([inline(text(`${SITE_TITLE} and ${SITE_TITLE}`))])
    const kinds   = block!.children!.map(child => child.type)
    expect(kinds.filter(kind => kind === 'span_open')).toHaveLength(2)
    expect(kinds.filter(kind => kind === 'span_close')).toHaveLength(2)
  })

  it('keeps the name itself as the words between the pair', () => {
    const [block] = walked([inline(text(`by ${SITE_TITLE}.`))])
    expect(block!.children!.map(child => child.content)).toStrictEqual(['by ', '', SITE_TITLE, '', '.'])
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    const tokens = walked([
      Object.assign(new Mint('heading_open'), {}),
      inline(text(SITE_TITLE)),
      Object.assign(new Mint('heading_close'), {}),
      Object.assign(new Mint('paragraph_open'), {}),
      inline(text(SITE_TITLE))
    ])
    expect(opened(tokens[1]!.children!)).toHaveLength(0)
    expect(opened(tokens[4]!.children!)).toHaveLength(1)
  })

  it('leaves a code span alone, since the package is written in lower case there', () => {
    const [block] = walked([inline(Object.assign(new Mint('code_inline'), { content: SITE_TITLE }))])
    expect(opened(block!.children!)).toHaveLength(0)
  })

  it.each([`${SITE_TITLE}s`, `pre-${SITE_TITLE}`, `${SITE_TITLE}_run`, SITE_TITLE.toLowerCase()])(
    'reads %s as part of another word rather than as the name',
    content => expect(opened(walked([inline(text(content))])[0]!.children!)).toHaveLength(0)
  )
})
