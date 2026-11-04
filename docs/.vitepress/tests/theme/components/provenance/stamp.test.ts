// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { type VNode, defineComponent, h } from 'vue'

const site = vi.hoisted(() => ({ provenance: undefined as unknown }))

// VitePress hands a component where the build stands only inside a running site.
vi.mock('vitepress', async original => ({ ...await original<object>(), useData: () => ({ theme: { value: site } }) }))

/**
 * Each drawing stood in for by a frame of its own, the ones whose record says
 * they set a values line setting the table their words hold folded shut.
 */
vi.mock('../../../../theme/components/openings/openings.ts', async () => {
  const { everyValue } = await import('@tidemark/kit/chrome')
  const Drawn          = defineComponent({
    props : { name: { required: true, type: String }, words: { default: undefined, type: Function } },
    setup : props => () => h('div', { class: 'tm-drawn' },
      [['catalog', 'ring'].includes(props.name) ? everyValue(props.words as () => VNode[]) : null])
  })
  return { opening: (name: string, { words }: { words?: () => VNode[] }) => h(Drawn, { name, words }) }
})

import { Figure }         from '../../../../theme/components/provenance/stamp.ts'
import { resizing, test } from '../../../common/harness/mounting.ts'
import { built }          from '../../../common/sandbox/built.ts'

site.provenance = built

/**
 * The figure `name` names, drawn inside a holder, with its words where given.
 */
const figured = (name: string, words?: () => VNode[]) =>
  mount({ render: () => h('div', [h(Figure, { name }, words ? { default: words } : {})]) }, { attachTo: document.body })

const table = () => [h('table', [h('tr', [h('td', 'A value')])])]

describe('a visual’s stamp', () => {
  test('stands on a line of its own beneath a visual that sets no values line, the visual marked with its key', () => {
    const page = figured('identity')
    expect([page.find('.tm-drawn').attributes('data-visual'), page.findAll('.tm-provenance-line > .tm-provenance').length])
      .toStrictEqual(['identity', 1])
  })

  test('stands beside the fold a valued visual shuts its table in, outside its summary, and on no line of its own', () => {
    const page = figured('ring', table)
    expect([
      page.findAll('.tm-values-stamped > .tm-values + .tm-provenance.tm-caps').length,
      page.find('summary .tm-provenance').exists(),
      page.find('.tm-provenance-line').exists()
    ]).toStrictEqual([1, false, false])
  })

  test('stands beneath nothing the build records as no visual', () => {
    expect(figured('sandbox').find('.tm-provenance').exists()).toBe(false)
  })

  test.each([
    { fields: 1, key: 'identity' },
    { fields: 2, key: 'catalog' },
    { fields: 3, key: 'ring'    }
  ])('opens on $fields fields for $key, each a word over a link where it can be read', ({ fields, key }) => {
    const links = figured(key, table).findAll('.tm-provenance-field a').map(link => link.attributes('href'))
    expect([links.length, links[0]]).toStrictEqual([fields, `${built.repository}/tree/${built.commit}`])
  })

  test('rests on the commit the build read and opens on a press, saying so to a screen reader', async () => {
    const page   = figured('identity')
    const button = page.find('.tm-provenance-open')
    const rest   = [button.text(), button.attributes('aria-expanded')]
    await button.trigger('click')
    expect([rest, button.attributes('aria-expanded'), page.find('.tm-provenance').classes('tm-provenance-on')])
      .toStrictEqual([[built.commit.slice(0, 7), 'false'], 'true', true])
  })

  test.each([
    { reaches: false, row: 400 },
    { reaches: true,  row: 210 }
  ])('makes the line’s words give way where its fields would reach them: $reaches', async ({ reaches, row }) => {
    const resized = resizing()
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([{ right: 200 }] as unknown as DOMRectList)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: row } as DOMRect)
    const page = figured('ring', table)
    await resized(640)
    expect(page.find('.tm-provenance').classes('tm-provenance-trades')).toBe(reaches)
  })
})
