import { describe, expect, it } from 'vitest'

import { GLOSSARY }        from '../../lib/glossary/entries.ts'
import { phrases }         from '../../lib/glossary/phrases.ts'
import { PAGES, pageFile } from '../common/pages.ts'

const entries = Object.entries(GLOSSARY)

describe('every entry', () => {
  // A definition is published prose, so it keeps the house connectives like any other sentence.
  it.each(entries)('%s says what the word means in a full sentence', (_, entry) => {
    expect(entry.definition).toBeHouseSentence()
    expect(entry.definition.length).toBeGreaterThan(40)
  })

  it.each(entries.filter(([, entry]) => entry.href))('%s points at a page the site builds', (_, entry) => {
    expect(PAGES).toContain(pageFile(entry.href!))
  })

  it.each(entries)('%s names itself among the spellings it answers to', term => {
    expect(phrases().get(term)).toBe(term)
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
