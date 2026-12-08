import { describe, expect, it } from 'vitest'

import { GLOSSARY_TERM }      from '../../../docs/.vitepress/lib/glossary/entries.ts'
import { TERM, glossaryMark } from '../../../docs/.vitepress/lib/markdown/glossary.ts'
import { WHOLE_MARK }         from '../../../docs/.vitepress/lib/markdown/whole.ts'
import { renderer }           from '../common/site/renderer.ts'

const md    = await renderer(glossaryMark)
const Token = new md.core.State('', md, {}).Token

const marked = (source: string): string[] => md.parse(source, {})
  .flatMap(token => token.children ?? [])
  .filter(token => token.type === TERM)
  .map(token => `${token.meta.term}:${token.content}`)

describe('explaining a word', () => {
  it('counts an alias as the entry it belongs to rather than as a word of its own', () => {
    expect(marked('the gauges report, so a tide gauge matters')).toStrictEqual(['tide gauge:gauges'])
  })

  it('lets a longer phrase win over the word sitting inside it', () => {
    expect(marked('the water surface elevation rises'))
      .toStrictEqual(['water surface elevation:water surface elevation'])
  })
})

describe('leaving a word as written', () => {
  it('marks again once that link has closed', () => {
    expect(marked('[a tide gauge](gauges.md) beside a datum')).toStrictEqual(['datum:datum'])
  })

  it('starts over on the next page, since the count is kept per page', () => {
    expect(marked('a datum')).toHaveLength(1)
    expect(marked('a datum')).toHaveLength(1)
  })
})

describe('rendering a marked word', () => {
  it('hands the word to the component that explains it, kept to one line', () => {
    expect(md.render('a datum'))
      .toBe(`<p>a <${GLOSSARY_TERM} term="datum" class="${WHOLE_MARK}">datum</${GLOSSARY_TERM}></p>\n`)
  })

  it.each(['a tide gauge', 'the CO-OPS series'])('keeps the short phrase in %s to one line', source => {
    expect(md.render(source)).toContain(`class="${WHOLE_MARK}"`)
  })

  it('lets a phrase of three words or more wrap as the prose around it does', () => {
    expect(md.render('the water surface elevation rises')).not.toContain(WHOLE_MARK)
  })

  it('escapes the word and the entry it names, so neither writes markup into the page', () => {
    const hostile = Object.assign(new Token(TERM, '', 0), { content: '<b>&', meta: { term: '"<i>' } })
    expect(md.renderer.render([hostile], md.options, {}))
      .toBe(`<${GLOSSARY_TERM} term="&quot;&lt;i&gt;" class="${WHOLE_MARK}">&lt;b&gt;&amp;</${GLOSSARY_TERM}>`)
  })
})
