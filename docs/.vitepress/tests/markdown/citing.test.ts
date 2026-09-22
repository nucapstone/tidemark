import { describe, expect, it } from 'vitest'

import { citeMark } from '../../lib/markdown/citing.ts'
import { renderer } from '../common/renderer.ts'

const md = await renderer(citeMark)

const cited = (source: string): string[] =>
  [...md.render(source).matchAll(/<sup class="footnote-ref"><a href="#footnote\d+">([^<]*)<\/a>/gu)]
    .map(([, caption]) => caption!)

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
