// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { h, nextTick }            from 'vue'

import { FRONT_KEY, type Front } from '../../../../../lib/shared/site/content-schemas.ts'
import { SECTIONS }              from '../../../../../lib/shared/site/registries.ts'
import { numbered, stacksOf }    from '../../../../../theme/components/front/reading-order/plate.ts'
import { built }                 from '../../../../common/front.ts'
import { test }                  from '../../../../common/mounting.ts'

const FRONT = (await built()).frontmatter[FRONT_KEY] as Front

/**
 * The plate's stacks with the section at `at` shown, beside the drawing of
 * every section in `reached`.
 */
const plated = (at: number, reached: readonly number[] = [at]): VueWrapper =>
  mount({ render: () => h('div', stacksOf(at, new Set(reached), FRONT)) })

describe('the plate’s stacks', () => {
  test('captions every section by number and name, showing the one reached and hiding the rest', () => {
    const layers = plated(2).findAll<HTMLElement>('.tm-reading-told .tm-reading-layer')
    expect(layers.map(layer => [layer.text(), layer.classes('tm-reading-shown'), layer.element.inert]))
      .toStrictEqual(SECTIONS.map((section, index) =>
        [`${numbered(index)} · ${section.label} · Today${section.today}`, index === 2, index !== 2]))
  })

  test('draws only the sections a reader has reached, each named by its section', () => {
    const drawn = plated(4, [0, 4]).findAll('.tm-reading-stack:not(.tm-reading-told) > .tm-reading-layer')
    expect(drawn.map(layer => layer.attributes('data-section'))).toStrictEqual(['0', '4'])
    expect(plated(0).find('.tm-reading-methods').exists()).toBe(false)
  })

  test('rests the captions on a datum drawn as the staff’s is', () => {
    expect(plated(0).get('.tm-reading-told .tm-reading-footing line').classes()).toStrictEqual(['tr-datum'])
  })
})

describe('each section’s drawing', () => {
  test.for([
    { cut: 'sources',      index: 1, mark: '.tm-pin' },
    { cut: 'related-work', index: 2, mark: '.tr-pip' }
  ])('cuts the drawing $cut opens on into the plate, with ids of its own', ({ cut, index, mark }) => {
    const sketch = plated(index).get(`.tm-reading-${cut}`)
    const ids    = [...sketch.html().matchAll(/\bid="([^"]+)"/gu)].map(([, id]) => id!)
    expect(sketch.findAll(mark).length).toBeGreaterThan(0)
    expect(sketch.attributes('inert')).toBeDefined()
    expect(ids.filter(id => !id.endsWith('-reading'))).toStrictEqual([])
  })

  test('sets the Gauges and Surveys plate as the sum the section rests on, each letter in its hue', () => {
    const formula = plated(0).get('.tm-reading-background .tm-sum')
    expect(formula.attributes('aria-label')).toBe('z equals h plus d')
    expect(formula.findAll('i').map(term => [term.text(), term.classes().at(-1)]))
      .toStrictEqual([['z', 'tr-tone-z'], ['h', 'tr-tone-h'], ['d', 'tr-tone-d']])
  })

  test('loads the analysis graph for The Computation plate', async () => {
    const plate = plated(3)
    await vi.dynamicImportSettled()
    await nextTick()
    expect(plate.get('.tm-reading-methods').html()).toContain('tm-dag-step')
  })

  test('sets the Tables by Name plate as the record its section opens on, field by field', () => {
    const record = plated(4).get('.tm-reading-record')
    expect(record.get('b').text()).toBe('CoopsStation')
    expect(record.findAll('dt').map(field => field.text()))
      .toStrictEqual([
        'accepted', 'datums', 'epoch', 'identifier', 'latitude', 'longitude', 'name', 'retired', 'units'
      ])
  })

  test('sets the Reproducing the Work plate as its setup page’s code block, copied as any block is', () => {
    const block = plated(5).get('.tm-reading-terminal > [class*="language-"]')
    const shown = FRONT.setup.slice(FRONT.setup.indexOf('<pre')).replaceAll(/<[^>]+>/gu, '').trim()
    expect(block.find('button.copy + .lang + pre.shiki').exists()).toBe(true)
    expect(block.get('pre').text()).toBe(shown)
  })
})
