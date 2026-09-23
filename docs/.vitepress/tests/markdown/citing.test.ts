import { describe, expect, it } from 'vitest'

import { citeMark } from '../../lib/markdown/citing.ts'
import { renderer } from '../common/renderer.ts'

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
