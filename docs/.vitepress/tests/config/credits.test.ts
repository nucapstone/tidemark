import { describe, expect, it } from 'vitest'

import shipped      from '../../lib/rendered/credits.json' with { type: 'json' }
import { HUES }     from '../../lib/shared/data/credits.ts'
import { credited } from '../common/front/front.ts'

/**
 * Each source the notices list, beside what the Credits render of it.
 */
const PAIRED = shipped.sources.map(source => [source.key, source, credited.sources.find(one => one.key === source.key)!] as const)

/**
 * The letters and digits of `words`.
 */
const letters = (words: string): string => words.replaceAll(/[^\p{L}\p{N}]/gu, '')

/**
 * The letters and digits a reader sees of the markup `html`.
 */
const read = (html: string): string => letters(html.replaceAll(/<[^>]+>|&\w+;/gu, ''))

describe('the sources the Credits set out', () => {
  it('keeps the kinds and every source’s short name and year as the notices give them', () => {
    expect([credited.kinds, credited.sources.map(({ key, kind, short, year }) => ({ key, kind, short, year }))])
      .toStrictEqual([shipped.kinds, shipped.sources.map(({ key, kind, short, year }) => ({ key, kind, short, year }))])
  })

  it('gives a hue to every kind the notices set apart, and to no other', () => {
    expect(Object.keys(HUES).toSorted()).toStrictEqual(shipped.kinds.toSorted())
  })

  it.each(PAIRED)('renders the citation of %s with its link opening', (_, source, rendered) => {
    expect(rendered.citation).toContain(`href="${/<(?<url>https?:[^>]+)>/u.exec(source.citation)!.groups!.url!}"`)
  })

  it.each(PAIRED.filter(([, source]) => source.acknowledgment === null))('sets out who produced %s where its terms ask for no acknowledgment', (_, source, rendered) => {
    expect(read(rendered.acknowledgment)).toBe(letters(source.producer))
  })

  it.each(PAIRED.filter(([, source]) => source.acknowledgment !== null))('renders the acknowledgment %s asks for', (_, source, rendered) => {
    expect(read(rendered.acknowledgment)).toBe(letters(source.acknowledgment!))
  })
})
