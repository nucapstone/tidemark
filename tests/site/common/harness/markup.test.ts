import { describe, expect, it } from 'vitest'

import { HIGHLIGHTED, overfineIn, styledIn } from './markup.ts'

describe('the coordinates a page writes', () => {
  it.each([
    { given: 'five places', markup: '<rect x="0.12345"></rect>' },
    { given: 'a number outside what places a mark', markup: '<i data-at="0.123456" style="--percent: 0.123456%"></i>' },
    { given: 'a paint share', markup: '<path fill-opacity="0.123456"></path>' }
  ])('passes $given', ({ markup }) => {
    expect(overfineIn(markup)).toStrictEqual([])
  })

  it.each([
    { given: 'a coordinate', markup: '<rect x="0.123456"></rect>', refused: 'x: 0.123456' },
    { given: 'a transform', markup: '<g transform="scale(0.123456)"></g>', refused: 'transform: scale(0.123456)' },
    { given: 'a placing style', markup: '<p style="left: 0.123456%"></p>', refused: 'left: 0.123456%' }
  ])('refuses $given', ({ markup, refused }) => {
    expect(overfineIn(markup)).toStrictEqual([refused])
  })
})

describe('the styles a page sets on its elements', () => {
  it('reads each one, leaving out what KaTeX and Shiki set', () => {
    const page = '<p style="color: red"><span class="katex"><i style="height: 1em"></i></span></p>'
               + '<pre class="shiki" style="--shiki-light: #fff"><b style="--shiki-dark: #000"></b></pre>'
    expect([styledIn(page), styledIn(page, [HIGHLIGHTED])])
      .toStrictEqual([['color: red'], ['color: red', 'height: 1em']])
  })
})
