import { describe, expect, it } from 'vitest'

import { CITED_AFTER, citeMark } from '../../lib/markdown/citing.ts'
import { renderer }              from '../common/renderer.ts'

const md = await renderer(citeMark)

const cited = (source: string): string[] => {
  const refs = md.parse(source, {})
    .flatMap(token => token.children ?? [])
    .filter(token => token.type === 'footnote_ref')
  const caption = md.renderer.rules.footnote_caption!
  return refs.map((_, index) => caption(refs, index, md.options, {}, md.renderer))
}

describe('how a citation is numbered', () => {
  it('numbers the first study on a page as one', () => {
    expect(cited('One[^a].\n\n[^a]: First.\n')).toStrictEqual(['[1]'])
  })

  it('numbers a second reference to one study exactly as it numbered the first', () => {
    expect(cited('One[^a], and again[^a], and again[^a].\n\n[^a]: First.\n'))
      .toStrictEqual(['[1]', '[1]', '[1]'])
  })

  it('keeps two studies apart, so a citation still says which one it points at', () => {
    expect(cited('One[^a], two[^b], three[^c].\n\n[^a]: A.\n[^b]: B.\n[^c]: C.\n'))
      .toStrictEqual(['[1]', '[2]', '[3]'])
  })
})

describe('setting two citations side by side', () => {
  it('gaps a mark the page writes straight after another', () => {
    const html = md.render('Both[^a][^b].\n\n[^a]: A.\n[^b]: B.\n')
    expect(html.match(new RegExp(CITED_AFTER, 'gu'))).toHaveLength(1)
  })

  it('leaves a mark alone where text or a space stands between it and the last one', () => {
    expect(md.render('One[^a], two[^b], and [^a] [^b].\n\n[^a]: A.\n[^b]: B.\n')).not.toContain(CITED_AFTER)
  })

  it('joins every back link after a study’s first to the one before it, so the arrows wrap together', () => {
    const html = md.render('One[^a], again[^a], and again[^a].\n\n[^a]: A.\n')
    expect(html.match(/\u00A0<a href="#footnote-ref1:\d"/gu)).toHaveLength(2)
    expect(html).toContain(' <a href="#footnote-ref1" class="footnote-backref">')
  })
})
