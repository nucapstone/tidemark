// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h }                from 'vue'

import { INPUTS, inputs } from '../../../../theme/components/front/inputs.ts'
import { test }           from '../../../common/mounting.ts'

describe('the inputs', () => {
  const words = [h('p', { class: 'said' }, 'The section’s own words.')]
  const cards = mount({ render: () => inputs(() => words) })

  test('sets one card per input in the order the comparison takes them, each with its stamps', () => {
    expect(cards.findAll('.tm-input-title').map(title => title.text()))
      .toStrictEqual(INPUTS.map(input => input.title))
    expect(cards.findAll('.tm-input').map(card => card.findAll('.tm-stamp').map(stamp => stamp.text())))
      .toStrictEqual(INPUTS.map(input => input.stamps))
  })

  test('stands every card on a bubble of its own', () => {
    expect(cards.findAll('.tm-input').every(card => card.classes('tm-bubble'))).toBe(true)
  })

  test('sets the two readings the sum adds wider than the rest', () => {
    expect(cards.findAll('.tm-input-adds .tm-input-title').map(title => title.text()))
      .toStrictEqual(['SWOT, through NASA Earthdata', 'The GMRI and NERACOOS gauges'])
  })

  test('links each source it names to the address its glossary entry cites', () => {
    expect(cards.findAll('.tm-input-title a').map(link => [link.text(), link.attributes('href')]))
      .toStrictEqual([
        ['NASA Earthdata', 'https://search.earthdata.nasa.gov/'],
        ['GMRI', 'https://gmri.org/'],
        ['NERACOOS', 'https://neracoos.org/'],
        ['NOAA', 'https://tidesandcurrents.noaa.gov/']
      ])
  })

  test('stamps the anchor gauges once for each agency', () => {
    expect(INPUTS[3]!.stamps).toStrictEqual(['NOAA · Public API', 'USGS · Public ERDDAP'])
  })

  test.each(INPUTS)('says what $title provides in a full sentence', input => {
    expect(input.says).toBeHouseSentence()
  })

  test('follows the cards with the section’s own words', () => {
    expect(cards.element.lastElementChild!.className).toBe('said')
  })
})
