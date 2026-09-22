import { describe, expect, it } from 'vitest'

import { TERM_MARK, glossaryMark } from '../../lib/markdown/glossary.ts'
import { renderer }                from '../common/renderer.ts'

const md = await renderer(glossaryMark)

const marked = (source: string): string[] =>
  [...md.render(source).matchAll(/<GlossaryTerm term="([^"]*)">([^<]*)<\/GlossaryTerm>/gu)]
    .map(([, term, word]) => `${term}:${word}`)

describe('explaining a word', () => {
  it('marks the first time a page writes it', () => {
    expect(marked('a tide gauge on the coast')).toStrictEqual(['tide gauge:tide gauge'])
  })

  it('leaves every later use of the same entry alone, so the page reads as prose', () => {
    expect(marked('a tide gauge, and a second tide gauge, and a gauge')).toHaveLength(1)
  })

  it('counts an alias as the entry it belongs to rather than as a word of its own', () => {
    expect(marked('the gauges report, so a tide gauge matters')).toStrictEqual(['tide gauge:gauges'])
  })

  it('keeps the page’s own spelling while naming the entry behind it', () => {
    expect(marked('two datums')).toStrictEqual(['datum:datums'])
  })

  it('lets a longer phrase win over the word sitting inside it', () => {
    expect(marked('the water surface elevation rises'))
      .toStrictEqual(['water surface elevation:water surface elevation'])
  })
})

describe('leaving a word as written', () => {
  it('leaves a word already inside a link alone, since it leads somewhere the reader chose', () => {
    expect(marked('[a tide gauge](gauges.md)')).toStrictEqual([])
  })

  it('marks again once that link has closed', () => {
    expect(marked('[a tide gauge](gauges.md) beside a datum')).toStrictEqual(['datum:datum'])
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    expect(marked('# a tide gauge')).toStrictEqual([])
  })

  it('leaves a code span alone, which is where a field name looks like a word', () => {
    expect(marked('the `datum` field')).toStrictEqual([])
  })

  it('starts over on the next page, since the count is kept per page', () => {
    expect(marked('a datum')).toHaveLength(1)
    expect(marked('a datum')).toHaveLength(1)
  })
})

describe('rendering a marked word', () => {
  it('hands the word to the component that explains it', () => {
    expect(md.render('a datum')).toContain('<GlossaryTerm term="datum">datum</GlossaryTerm>')
  })

  it('escapes what it writes, through the escaping the renderer itself applies', () => {
    expect(md.utils.escapeHtml('<b>&"')).toBe('&lt;b&gt;&amp;&quot;')
  })
})

describe('the mark itself', () => {
  it('names the class the theme paints', () => {
    expect(TERM_MARK).toBe('tm-term')
  })
})
