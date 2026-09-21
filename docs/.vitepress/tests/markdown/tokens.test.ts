import { describe, expect, it } from 'vitest'

import { KEEP, type Piece, bodyInlines, bounded, replaceText } from '../../lib/markdown/tokens.ts'

/** The token markdown-it mints, carrying only what these rules read off it. */
class Mint implements Piece {
  children: Piece[] | null = null
  content = ''
  level = 0
  type: string
  constructor(type: string) { this.type = type }
}

const text = (content: string): Piece => Object.assign(new Mint('text'), { content })

const of = (type: string): Piece => new Mint(type)

const inline = (...children: Piece[]): Piece =>
  Object.assign(new Mint('inline'), { children })

const shout = (found: RegExpExecArray): Piece[] =>
  [Object.assign(new Mint('shout'), { content: found[1]! })]

const pattern = (): RegExp => bounded('pass')

/** A caller that lets the first match through untouched and rewrites every one after it. */
function afterTheFirst(): (found: RegExpExecArray) => Piece[] | null {
  let seen = 0
  return found => (seen++ === 0 ? KEEP : shout(found))
}

const unlinked = (children: Piece[]): Piece[] =>
  children.filter(child => !child.type.startsWith('link_'))

const read = (children: Piece[]): string =>
  children.map(child => (child.type === 'text' ? child.content : `[${child.content}]`)).join('')

describe('a bounded pattern', () => {
  it.each([
    { finds: true,  says: 'the word on its own', text: 'a pass crosses' },
    { finds: true,  says: 'the word ending a sentence', text: 'one more pass.' },
    { finds: true,  says: 'the word opening a sentence', text: 'pass after pass' },
    { finds: false, says: 'the word inside a longer one', text: 'passes and passing' },
    { finds: false, says: 'the word inside a hyphenated compound', text: 'a half-pass-width' },
    { finds: false, says: 'the word inside an underscored name', text: 'pass_number' }
  ])('finds $says', ({ finds, text: source }) => {
    expect(bounded('pass').test(source)).toBe(finds)
  })

  it('reads the phrase back as its first group', () => {
    expect(bounded('sea surface height').exec('the sea surface height rises')?.[1]).toBe('sea surface height')
  })

  it('lets the longest of several phrases win where they are given longest first', () => {
    const either = bounded(['sea surface height', 'height'].join('|'))
    expect(either.exec('the sea surface height')?.[1]).toBe('sea surface height')
  })
})

describe('walking a page body', () => {
  it('visits the children of every inline token', () => {
    const page = [inline(text('one')), of('paragraph_open'), inline(text('two'))]
    const seen: string[] = []
    bodyInlines({ tokens: page }, children => { seen.push(read(children)); return children })
    expect(seen).toStrictEqual(['one', 'two'])
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    const page = [
      of('heading_open'), inline(text('titled')), of('heading_close'),
      of('paragraph_open'), inline(text('body'))
    ]
    const seen: string[] = []
    bodyInlines({ tokens: page }, children => { seen.push(read(children)); return children })
    expect(seen).toStrictEqual(['body'])
  })

  it('walks a token carrying no children without failing', () => {
    const page = [Object.assign(new Mint('inline'), { children: null })]
    expect(() => bodyInlines({ tokens: page }, children => children)).not.toThrow()
  })
})

describe('replacing runs of text', () => {

  it('cuts one run into the text around each match', () => {
    const out = replaceText([text('one pass then another pass here')], Mint, pattern(), shout)
    expect(read(out)).toBe('one [pass] then another [pass] here')
  })

  it('keeps a run carrying no match as the one token it was', () => {
    const only = text('nothing to find')
    expect(replaceText([only], Mint, pattern(), shout)).toStrictEqual([only])
  })

  it('leaves every token that is not text alone, which is how a code span survives', () => {
    const span = Object.assign(new Mint('code_inline'), { content: 'pass' })
    expect(replaceText([span], Mint, pattern(), shout)).toStrictEqual([span])
  })

  it('leaves a match the caller declines exactly as the page wrote it', () => {
    const out = replaceText([text('one pass here')], Mint, pattern(), () => KEEP)
    expect(read(out)).toBe('one pass here')
  })

  it('carries on scanning after a match the caller declines', () => {
    const out = replaceText([text('pass and pass')], Mint, pattern(), afterTheFirst())
    expect(read(out)).toBe('pass and [pass]')
  })

  it.each([
    { inLinks: true,  reads: 'a [pass] over' },
    { inLinks: false, reads: 'a pass over' }
  ])('rewrites text inside a link when told to ($inLinks)', ({ inLinks, reads }) => {
    const out = replaceText(
      [of('link_open'), text('a pass over'), of('link_close')], Mint, pattern(), shout, inLinks)
    expect(read(unlinked(out))).toBe(reads)
  })

  it('rewrites again once a link has closed', () => {
    const out = replaceText(
      [of('link_open'), text('a pass'), of('link_close'), text('and a pass')], Mint, pattern(), shout, false)
    expect(read(unlinked(out))).toBe('a passand a [pass]')
  })
})
