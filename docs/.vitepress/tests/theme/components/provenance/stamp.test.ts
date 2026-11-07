// @vitest-environment happy-dom
import { mount }                                 from '@vue/test-utils'
import { describe, expect, onTestFinished, vi } from 'vitest'
import { type VNode, defineComponent, h, nextTick } from 'vue'

import type { Provenance } from '../../../../lib/shared/sandbox/schemas.ts'

const site = vi.hoisted(() => ({ provenance: undefined as unknown }))

// VitePress hands a component where the build stands only inside a running site.
vi.mock('vitepress', async original => ({ ...await original<object>(), useData: () => ({ theme: { value: site } }) }))

/**
 * Each drawing stood in for by a frame of its own, the ones whose record says
 * they set a values line setting the table their words hold folded shut.
 */
vi.mock('../../../../theme/components/openings/openings.tsx', async () => {
  const { everyValue } = await import('@tidemark/kit/chrome')
  const Drawn          = defineComponent({
    props : { name: { required: true, type: String }, words: { default: undefined, type: Function } },
    setup : props => () => h('div', { class: 'tm-drawn' },
      [(site.provenance as Provenance).visuals.find(each => each.key === props.name)?.valued ? everyValue(props.words as () => VNode[]) : null])
  })
  return { opening: (name: string, { words }: { words?: () => VNode[] }) => h(Drawn, { name, words }) }
})

import { DATA }                                        from '../../../../lib/shared/sandbox/schemas.ts'
import { Figure, StampLine }                           from '../../../../theme/components/provenance/stamp.tsx'
import { resizing, test }                              from '../../../common/harness/mounting.ts'
import { DRAFTING, LATER, MIDWEEK, built, stationsAt } from '../../../common/sandbox/built.ts'

site.provenance = built

/**
 * The figure `name` names, drawn inside a holder, with its words where given.
 */
const figured = (name: string, words?: () => VNode[]) =>
  mount({ render: () => h('div', [h(Figure, { name }, words ? { default: words } : {})]) }, { attachTo: document.body })

const table = () => [h('table', [h('tr', [h('td', 'A value')])])]

describe('a visual’s stamp', () => {
  test('stands on a line of its own beneath a visual reading data that sets no values line, the visual marked with its key', () => {
    const page = figured('anchors')
    expect([page.find('.tm-drawn').attributes('data-visual'), page.findAll('[data-stamp-line] > [data-stamp]').length])
      .toStrictEqual(['anchors', 1])
  })

  test.each(['identity', 'palette', 'measurement_sum'])('stands beneath no visual reading no data, such as %s, which keeps its key', key => {
    const page = figured(key, table)
    expect([page.find('.tm-drawn').attributes('data-visual'), page.find('[data-stamp]').exists()]).toStrictEqual([key, false])
  })

  test('stands beside the fold a valued visual shuts its table in, outside its summary, and on no line of its own', () => {
    const page = figured('ring', table)
    expect([
      page.findAll('.tm-values-stamped > .tm-values + [data-stamp].caps').length,
      page.find('summary [data-stamp]').exists(),
      page.find('[data-stamp-line]').exists()
    ]).toStrictEqual([1, false, false])
  })

  test.each([
    { key: 'coast',           lines: 1 },
    { key: 'measurement_sum', lines: 0 }
  ])('sets $lines line of its own for $key under the name the renderer writes after an embedded drawing', ({ key, lines }) => {
    expect(mount(StampLine, { props: { name: key } }).findAll('[data-stamp-line]').length).toBe(lines)
  })

  test('stands beneath nothing the build records as no visual', () => {
    expect(figured('sandbox').find('[data-stamp]').exists()).toBe(false)
  })

  test.each([
    { fields: 3, key: 'catalog' },
    { fields: 3, key: 'ring'    }
  ])('opens on $fields fields for $key, each a word over a link set in the case its source writes it', ({ fields, key }) => {
    const links = figured(key, table).findAll('[data-stamp] [role=group] a')
    expect([links.length, links[0]?.attributes('href'), links.filter(link => !link.classes('normal-case'))])
      .toStrictEqual([fields, `${built.repository}/tree/${built.commit}`, []])
  })

  test('rests on the commit the build read and opens on a press, saying so to a screen reader', async () => {
    const page   = figured('anchors')
    const button = page.find('[data-stamp] button')
    const rest   = [button.text(), button.attributes('aria-expanded')]
    await button.trigger('click')
    expect([rest, button.attributes('aria-expanded'), page.find('[data-stamp]').attributes('data-on')])
      .toStrictEqual([[built.commit.slice(0, 7), 'false'], 'true', ''])
  })
})

describe('a visual’s stamp against the words of its line', () => {
  test.each([
    { key: 'anchors', watched: [] },
    { key: 'ring',     watched: ['DIV', 'SUMMARY'] }
  ])('measures $key again as each element moving its fields against its words resizes: $watched', async ({ key, watched }) => {
    const observe = vi.fn<(element: Element) => void>()
    vi.stubGlobal('ResizeObserver', vi.fn(function observer() {
      return { disconnect: vi.fn<() => void>(), observe, unobserve: vi.fn<() => void>() }
    }))
    figured(key, table)
    await nextTick()
    expect(observe.mock.calls.map(([element]) => element.tagName).toSorted()).toStrictEqual(watched)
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
    expect(page.find('[data-stamp]').attributes('data-trades') !== undefined).toBe(reaches)
  })
})

describe('a stamp over two releases', () => {
  test.each([
    { provenance: MIDWEEK,  sets: [['Release', [DATA['schedule.json'].release, LATER]]]                   },
    { provenance: DRAFTING, sets: [['Unreleased', [DATA['schedule.json'].release]], ['Release', [LATER]]] }
  ])('sets the word each release’s state takes over that release', ({ provenance, sets }) => {
    stationsAt(LATER)
    site.provenance = provenance
    onTestFinished(() => { site.provenance = built })
    const shown = figured('ring', table).findAll('[data-stamp] [role=group] > span').slice(2)
    expect(shown.map(each => [each.find('span').text(), each.findAll('a').map(link => link.text())])).toStrictEqual(sets)
  })
})
