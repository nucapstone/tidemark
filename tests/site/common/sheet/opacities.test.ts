import { describe, expect, it } from 'vitest'

import { flatOpacitiesIn } from './opacities.ts'

describe('the opacities a page sets on its marks', () => {
  it.each([
    { given: 'one mark at a literal', markup: '<g><path opacity="0.4"></path></g>', refused: ['0.4'] },
    { given: 'a run of marks at one literal', markup: '<g><path opacity="0.4"></path><path opacity="0.4"></path>'
      + '<path opacity="0.4"></path></g>', refused: ['0.4', '0.4', '0.4'] },
    { given: 'a run stepping through two values', markup: '<g><path opacity="0.4"></path><path opacity="0.5"></path>'
      + '<path opacity="0.4"></path></g>', refused: ['0.4', '0.5', '0.4'] },
    { given: 'a literal in a style attribute', markup: '<p style="opacity: 0.4"></p>', refused: ['0.4'] },
    { given: 'three tags at one value each', markup: '<g><path opacity="0.2"></path><rect opacity="0.3"></rect>'
      + '<circle opacity="0.4"></circle></g>', refused: ['0.2', '0.3', '0.4'] },
    { given: 'three nested parents at one value each', markup: '<g><path opacity="0.2"></path><g>'
      + '<path opacity="0.3"></path><g><path opacity="0.4"></path></g></g></g>', refused: ['0.2', '0.3', '0.4'] }
  ])('refuses $given', ({ markup, refused }) => {
    expect(flatOpacitiesIn(markup)).toStrictEqual(refused)
  })

  it.each([
    { given: 'a run computing a value per line', markup: '<g><path opacity="0.2"></path><path opacity="0.3"></path>'
      + '<path opacity="0.4"></path></g>' },
    { given: 'a declared step', markup: '<g><path opacity="var(--tm-opacity-40)"></path></g>' },
    { given: 'a declared step in a style attribute', markup: '<p style="opacity: var(--tm-opacity-40)"></p>' },
    { given: 'a hidden mark', markup: '<path opacity="0"></path>' },
    { given: 'what KaTeX sets', markup: '<span class="katex"><i style="opacity: 0.4"></i></span>' }
  ])('passes $given', ({ markup }) => {
    expect(flatOpacitiesIn(markup)).toStrictEqual([])
  })
})
