// @vitest-environment happy-dom
import { type Tile, drawn, keyTiles, markKey } from '@tidemark/kit/chrome'
import { mount }                               from '@vue/test-utils'
import { describe, expect, it }                from 'vitest'
import { defineComponent, h }                  from 'vue'

/**
 * A key in a chart's corner naming two marks, one in the hue of its kind and
 * one in an ink of its own.
 */
const keyed = () => mount(defineComponent({
  setup: () => () => markKey('tm-chart-corner', [
    { hue: 'tr-anchor', mark: drawn('<svg viewBox="0 0 18 18"></svg>'), name: 'Anchor' },
    { ink: 'var(--tr-accent)', mark: h('i', { class: 'tm-dot' }), name: 'an entry' },
    { ink: 'var(--tr-sand)', mark: h('i', { class: 'tm-dot' }), name: 'came from', word: 'var(--tm-cashmere-text)' }
  ])
}))

/**
 * Two tiles of a key, the second carrying a mark beside its drawing.
 */
const TILES: readonly Tile[] = [
  { drawn: '<svg viewBox="0 0 20 20"></svg>', entry: 'station', hue: 'var(--tm-link)', name: h('code', {}, 'station'), told: 'Which gauge' },
  {
    beside : h('i', { class: 'tm-beside' }),
    drawn  : '<svg viewBox="0 0 20 20"></svg>',
    entry  : 'pass_number',
    hue    : 'var(--tr-accent)',
    name   : h('code', {}, 'pass_number'),
    told   : 'Which pass'
  }
]

/**
 * A key set out in `TILES`, lighting the entry `lit`.
 */
const tiled = (lit?: string) => mount(defineComponent({ setup: () => () => keyTiles(TILES, lit) }))

describe('the key in a chart’s corner', () => {
  it('stands in the corner its chart names, as a list a screen reader announces', () => {
    const key = keyed()
    expect([key.classes(), key.attributes('role'), key.attributes('aria-label')])
      .toStrictEqual([expect.arrayContaining(['tm-mark-key', 'tm-chart-corner']), 'list', 'What each mark stands for'])
  })

  it('names each mark it stacks, in the order the chart gives them', () => {
    expect(keyed().findAll('.tm-mark-key-name').map(name => name.text()))
      .toStrictEqual(['Anchor', 'an entry', 'came from'])
  })

  it('gives every row a stop of its own, so a keyboard reaches each name', () => {
    expect(keyed().findAll('.tm-mark-key-row').map(row => row.attributes('tabindex'))).toStrictEqual(['0', '0', '0'])
  })

  it('takes a row’s hue from its kind, or its ink from the chart where the row names no kind', () => {
    const [kind, inked] = keyed().findAll('.tm-mark-key-row')
    expect([kind!.classes('tr-anchor'), kind!.attributes('style'), inked!.attributes('style')])
      .toStrictEqual([true, undefined, '--tm-mark-ink: var(--tr-accent);'])
  })

  it('sets a row’s words in a color of their own where the chart names one beside its ink', () => {
    const [, , worded] = keyed().findAll('.tm-mark-key-row')
    expect(worded!.attributes('style')).toBe('--tm-mark-ink: var(--tr-sand); --tm-mark-word: var(--tm-cashmere-text);')
  })

  it('sets a mark drawn from markup or a node at the size a key sets it', () => {
    expect(keyed().get('.tm-mark-key-mark').html()).toContain('viewBox="0 0 18 18"')
    const rendered = mount(defineComponent({ setup: () => () => drawn(h('svg', { viewBox: '0 0 18 18' })) }))
    expect(rendered.classes('tm-mark-key-mark')).toBe(true)
    expect(rendered.html()).toContain('viewBox="0 0 18 18"')
  })
})

describe('a key set out in tiles', () => {
  it('rings a focused tile in the paint of its own marks only on keyboard focus', () => {
    expect(tiled().get('.tm-key-tile').classes()).toEqual(expect.arrayContaining([
      'focus-visible:before:border-2', 'focus-visible:before:border-key-hue', 'focus-visible:before:opacity-100'
    ]))
  })
  it('sets every entry out as a tile in the order given, each a stop for the keyboard naming its entry', () => {
    expect(tiled().findAll('.tm-key-tile').map(tile => [tile.attributes('data-entry'), tile.attributes('tabindex')]))
      .toStrictEqual([['station', '0'], ['pass_number', '0']])
  })

  it('draws each entry’s mark in its well over its name and what it records', () => {
    const [first] = tiled().findAll('.tm-key-tile')
    expect([first!.get('.tm-key-drawn').html(), first!.get('.tm-key-head').text(), first!.get('.tm-key-told').text()])
      .toStrictEqual([expect.stringContaining('viewBox="0 0 20 20"'), 'station', 'Which gauge'])
  })

  it('sets anything a tile carries beside its mark in its well', () => {
    const [, second] = tiled().findAll('.tm-key-tile')
    expect(second!.find('.tm-key-well .tm-beside').exists()).toBe(true)
  })

  it('takes each tile’s hue from the entry it names', () => {
    expect(tiled().findAll('.tm-key-tile').map(tile => tile.attributes('style')))
      .toStrictEqual(['--tm-key-hue: var(--tm-link);', '--tm-key-hue: var(--tr-accent);'])
  })

  it.each([
    { lighting: false, lit: undefined,     tiles: [false, false] },
    { lighting: true,  lit: 'pass_number', tiles: [false, true]  }
  ])('lights the tile of $lit alone and marks the key as lighting while one is lit', ({ lighting, lit, tiles }) => {
    const wrapper = tiled(lit)
    expect([wrapper.classes('tm-key-lighting'), wrapper.findAll('.tm-key-tile').map(tile => tile.classes('tm-key-lit'))])
      .toStrictEqual([lighting, tiles])
  })
})
