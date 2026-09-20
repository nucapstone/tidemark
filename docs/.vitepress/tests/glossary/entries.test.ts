import { existsSync }           from 'node:fs'
import path                     from 'node:path'
import { describe, expect, it } from 'vitest'

import { GLOSSARY }  from '../../lib/glossary/entries.ts'
import { phrases }   from '../../lib/glossary/phrases.ts'
import { pagesDir }  from '../../lib/shared/paths.ts'

const entries = Object.entries(GLOSSARY)

const pages = pagesDir(import.meta.url)

describe('every entry', () => {
  it.each(entries)('%s says what the word means in a full sentence', (_, entry) => {
    expect(entry.definition.trim().endsWith('.')).toBe(true)
    expect(entry.definition.length).toBeGreaterThan(40)
  })

  // The house connectives, since a definition is published prose like any other.
  it.each(entries)('%s joins its clauses with a word rather than a mark', (_, entry) => {
    expect(entry.definition).not.toMatch(/—/u)
    expect(entry.definition).not.toMatch(/[a-z]; [a-z]/u)
  })

  it.each(entries.filter(([, entry]) => entry.href))('%s points at a page the site builds', (_, entry) => {
    expect(existsSync(path.join(pages, `${entry.href!.replace(/^\//u, '')}.md`))).toBe(true)
  })

  it.each(entries)('%s names itself among the spellings it answers to', term => {
    expect(phrases().get(term as unknown as string)).toBe(term)
  })
})

describe('the entries as a set', () => {
  it('reads in alphabetical order, ignoring how each one is capitalized', () => {
    const written = entries.map(([term]) => term)
    expect(written).toStrictEqual(written.toSorted((one, other) =>
      one.toLowerCase().localeCompare(other.toLowerCase())))
  })

  it('claims no spelling twice, since the match would fall to whichever came first', () => {
    expect(() => phrases()).not.toThrow()
  })

  it('offers the longest spelling first, so a phrase wins over a word inside it', () => {
    const lengths = [...phrases().keys()].map(spelling => spelling.length)
    expect(lengths).toStrictEqual(lengths.toSorted((one, other) => other - one))
  })
})

describe('reading a glossary of its own', () => {
  it('refuses two entries that claim one spelling', () => {
    const clashing = {
      one : { aliases: ['shared'], definition: 'The first.' },
      two : { aliases: ['shared'], definition: 'The second.' }
    }
    expect(() => phrases(clashing)).toThrow(/shared/u)
  })

  it('accepts an entry that names one spelling twice over', () => {
    expect(() => phrases({ one: { aliases: ['one'], definition: 'Itself.' } })).not.toThrow()
  })
})
