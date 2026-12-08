import { describe, expect, it } from 'vitest'

import shipped      from '../../../docs/.vitepress/lib/rendered/credits.json' with { type: 'json' }
import { HUES }     from '../../../docs/.vitepress/lib/shared/data/credits.ts'
import { credited } from '../common/front/front.ts'

/**
 * Each source the notices list, beside what the Credits render of it.
 */
const PAIRED = shipped.sources.map(source => [source.key, source, credited.sources.find(one => one.key === source.key)!] as const)

/**
 * The words a reader sees of the markup `html`.
 */
const read = (html: string): string => html.replaceAll(/<[^>]+>/gu, '')
  .replaceAll('&quot;', '"')
  .replaceAll('&amp;', '&')

describe('the sources the Credits set out', () => {
  it('keeps the kinds and every source’s short name and year as the notices give them', () => {
    expect([credited.kinds, credited.sources.map(({ key, kind, short, year }) => ({ key, kind, short, year }))])
      .toStrictEqual([shipped.kinds, shipped.sources.map(({ key, kind, short, year }) => ({ key, kind, short, year }))])
  })

  it('gives a hue to every kind the notices set apart, and to no other', () => {
    expect(Object.keys(HUES).toSorted()).toStrictEqual(shipped.kinds.toSorted())
  })

  it.each(PAIRED)('renders %s’s citation up to its link, keeping that address', (_, source, rendered) => {
    const { url, words } = /^(?<words>.+?) <(?<url>https?:[^>]+)>\.?$/u.exec(source.citation)!.groups!
    expect([read(rendered.citation), rendered.link]).toStrictEqual([words!.replaceAll('*', ''), url])
  })
})
