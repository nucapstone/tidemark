import { describe, expect, it } from 'vitest'

import * as tokens  from '../../lib/markdown/tokens.ts'
import { renderer } from '../common/site/renderer.ts'

const md    = await renderer()
const Token = new md.core.State('', md, {}).Token

function afterTheFirst(): (found: RegExpExecArray) => tokens.Piece[] | null {
  let seen = 0
  return found => seen++ === 0 ? tokens.KEEP : shout(found)
}

const inlineOf = (source: string): tokens.Piece[] =>
  parsed(source).find(token => token.type === 'inline')!.children!

const parsed = (source: string): tokens.Piece[] => md.parse(source, {})

const pattern = (): RegExp => tokens.bounded('pass')

const read = (children: tokens.Piece[]): string =>
  children.map(child => child.type === 'text' ? child.content : `[${child.content}]`).join('')

const shout = (found: RegExpExecArray): tokens.Piece[] =>
  [Object.assign(new Token('shout', '', 0), { content: found[1]! })]

const unlinked = (children: tokens.Piece[]): tokens.Piece[] =>
  children.filter(child => !child.type.startsWith('link_'))

function visited(source: string): string[] {
  const seen: string[] = []
  tokens.bodyInlines({ tokens: parsed(source) }, children => { seen.push(read(children)); return children })
  return seen
}

describe('a bounded pattern', () => {
  it.each([
    { finds: true,  says: 'the word on its own', text: 'a pass crosses' },
    { finds: true,  says: 'the word ending a sentence', text: 'one more pass.' },
    { finds: true,  says: 'the word opening a sentence', text: 'pass after pass' },
    { finds: false, says: 'the word inside a longer one', text: 'passes and passing' },
    { finds: false, says: 'the word inside a hyphenated compound', text: 'a half-pass-width' },
    { finds: false, says: 'the word inside an underscored name', text: 'pass_number' }
  ])('finds $says', ({ finds, text: source }) => {
    expect(tokens.bounded('pass').test(source)).toBe(finds)
  })

  it('reads the phrase back as its first group', () => {
    const phrase = 'sea surface height'
    expect(tokens.bounded(phrase).exec(`the ${phrase} rises`)?.[1]).toBe(phrase)
  })

  it('lets the longest of several phrases win where they are given longest first', () => {
    const either = tokens.bounded(['sea surface height', 'height'].join('|'))
    expect(either.exec('the sea surface height')?.[1]).toBe('sea surface height')
  })
})

describe('walking a page body', () => {
  it('visits the children of every inline token', () => {
    expect(visited('one\n\ntwo')).toStrictEqual(['one', 'two'])
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    expect(visited('# titled\n\nbody')).toStrictEqual(['body'])
  })

  it('walks a token carrying no children without failing', () => {
    const page = [new Token('inline', '', 0)]
    expect(() => tokens.bodyInlines({ tokens: page }, children => children)).not.toThrow()
  })
})

describe('replacing runs of text', () => {
  it('cuts one run into the text around each match', () => {
    const out = tokens.replaceText(inlineOf('one pass then another pass here'), Token, pattern(), shout)
    expect(read(out)).toBe('one [pass] then another [pass] here')
  })

  it('keeps a run carrying no match as the one token it was', () => {
    const only = inlineOf('nothing to find')
    expect(tokens.replaceText(only, Token, pattern(), shout)).toStrictEqual(only)
  })

  it('leaves every token that is not text alone, which is how a code span survives', () => {
    const span = inlineOf('`pass`')
    expect(tokens.replaceText(span, Token, pattern(), shout)).toStrictEqual(span)
  })

  it('leaves a match the caller declines exactly as the page wrote it', () => {
    const out = tokens.replaceText(inlineOf('one pass here'), Token, pattern(), () => tokens.KEEP)
    expect(read(out)).toBe('one pass here')
  })

  it('carries on scanning after a match the caller declines', () => {
    const out = tokens.replaceText(inlineOf('pass and pass'), Token, pattern(), afterTheFirst())
    expect(read(out)).toBe('pass and [pass]')
  })

  it.each([
    { inLinks: true,  reads: 'a [pass] over' },
    { inLinks: false, reads: 'a pass over' }
  ])('rewrites text inside a link when told to ($inLinks)', ({ inLinks, reads }) => {
    const out = tokens.replaceText(inlineOf('[a pass over](x)'), Token, pattern(), shout, inLinks)
    expect(read(unlinked(out))).toBe(reads)
  })

  it('rewrites again once a link has closed', () => {
    const out = tokens.replaceText(inlineOf('[a pass](x)and a pass'), Token, pattern(), shout, false)
    expect(read(unlinked(out))).toBe('a passand a [pass]')
  })
})
