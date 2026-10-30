// @vitest-environment happy-dom
import { flushPromises, mount }       from '@vue/test-utils'
import { describe, expect, vi }       from 'vitest'
import { defineComponent, h, inject } from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {}, params: {} as Record<string, string>, provenance: undefined as unknown, sidebar: {} }))

// VitePress hands a component where the build stands and the page's data only inside a running site.
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  dataSymbol : Symbol('data'),
  useData    : () => ({
    frontmatter : { value: site.frontmatter },
    page        : { value: { relativePath: 'reproduce/sandbox/index.md' } },
    params      : { value: site.params },
    theme       : { value: site }
  }),
  withBase   : (path: string) => path
}))

// The configuration serves the frontmatter of the front page alone, which a visual standing there reads.
vi.mock('virtual:tidemark-placed.json', () => ({ default: { 'index.md': { front: 'served' } } }))

// Each visual stands in as a frame naming it beside the page data the glass hands it, since each draws on its own page's suite.
vi.mock('../../../../theme/components/openings/openings.ts', async () => {
  const { dataSymbol } = await import('vitepress')
  const Stood          = defineComponent({
    props: { name: { required: true, type: String } },
    setup(props) {
      const data = inject(dataSymbol) as { frontmatter: { value: unknown }, page: { value: { relativePath: string } } }
      return () => h('div', {
        'class'      : 'tm-stood',
        'data-front' : JSON.stringify(data.frontmatter.value),
        'data-page'  : data.page.value.relativePath,
        'data-stood' : props.name
      }, props.name)
    }
  })
  return { opening: (name: string) => h(Stood, { name }) }
})

import { DURATIONS }           from '../../../../lib/shared/drawing/timing.ts'
import { LIFTED, liftedAt }    from '../../../../lib/shared/sandbox/cabinet.ts'
import type { Replayed }       from '../../../../lib/shared/sandbox/replay.ts'
import { Cabinet }             from '../../../../theme/components/sandbox/cabinet.ts'
import { after, asking, test } from '../../../common/harness/mounting.ts'
import { built, listed }       from '../../../common/sandbox/built.ts'
import { SIDEBAR }             from '../../../common/site/sidebar.ts'

Object.assign(site, { provenance: built, sidebar: SIDEBAR })

const READING = listed

/**
 * A replay whose every check passed and whose rebuild matched the release's
 * site in every file.
 */
const REPLAYED: Replayed = {
  checks   : {
    excerpt   : { command: 'excerpt', lines: [], passed: true },
    render    : { command: 'render', lines: [], passed: true },
    schedule  : { command: 'schedule', lines: [], passed: true },
    snapshots : { command: 'snapshots', lines: [], passed: true }
  },
  commit   : built.commit,
  compared : { differ: [], rebuilt: [], released: [], same: 230 },
  release  : '1.1.0',
  tag      : '1.1.0'
}

/**
 * The cabinet on a site that serves `replayed` beside the build, or none, and
 * each visual's page as markup holding the visual under its key, on the page
 * the sandbox builds for the visual `lifted` names, or on its index.
 */
async function opened(replayed: Replayed | null = null, lifted?: string) {
  site.params = lifted === undefined ? {} : { [LIFTED]: lifted }
  window.history.replaceState(null, '', lifted === undefined ? '/reproduce/sandbox/' : `/reproduce/sandbox/${lifted}`)
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.endsWith('replay.json')
    ? new Response(replayed && JSON.stringify(replayed), { status: replayed ? 200 : 404 })
    : new Response(READING.map(visual => `<div data-visual="${visual.key}"><p id="kept">${visual.key}</p></div>`).join(''), { status: 200 }))))
  const cabinet = mount(Cabinet, { attachTo: document.body })
  await flushPromises()
  return cabinet
}

describe('the sandbox’s cabinet', () => {
  test('stands a drawer for each part of the site holding a visual that reads data, the first drawn out', async () => {
    const cabinet = await opened()
    const fronts  = cabinet.findAll('.tm-cabinet-front')
    expect([fronts.length > 1, fronts[0]!.text(), fronts.map(front => front.attributes('aria-expanded')).indexOf('true')])
      .toStrictEqual([true, `The Front Page${READING.filter(visual => visual.page === 'index.md').length} visuals`, 0])
  })

  test('opens on the first visual, drawn on the glass beneath what it reads', async () => {
    const cabinet = await opened()
    expect([cabinet.find('.tm-stack-now .tm-cabinet-at').text(), cabinet.find('.tm-cabinet-stage .tm-stood').text()])
      .toStrictEqual([`01 of ${READING.length}`, READING[0]!.key])
  })

  test('lifts a visual pressed in its tray onto the glass, its place left marked and the address naming it', async () => {
    const cabinet = await opened()
    vi.spyOn(HTMLElement.prototype, 'animate').mockReturnValue(new EventTarget() as Animation)
    const piece = cabinet.findAll('.tm-cabinet-piece')[1]!
    await piece.trigger('click')
    await after(DURATIONS.lead + DURATIONS.settle)
    await flushPromises()
    expect([piece.classes('tm-cabinet-lifted'), location.pathname, cabinet.find('.tm-cabinet-stage .tm-stood').text()])
      .toStrictEqual([true, liftedAt(READING[1]!), READING[1]!.key])
  })

  test('raises no picture off the tray for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const cabinet = await opened()
    const animate = vi.spyOn(HTMLElement.prototype, 'animate')
    await cabinet.findAll('.tm-cabinet-piece')[1]!.trigger('click')
    expect(animate).not.toHaveBeenCalled()
  })

  test('opens with the visual its page lifts on the glass and its drawer drawn out', async () => {
    const last    = READING.at(-1)!
    const cabinet = await opened(null, last.key)
    await after(DURATIONS.lead + DURATIONS.settle)
    await flushPromises()
    expect([cabinet.find('.tm-cabinet-stage .tm-stood').text(), cabinet.find('.tm-cabinet-out .tm-cabinet-lifted').exists()])
      .toStrictEqual([last.key, true])
  })

  test('draws a visual on the glass under its own page’s path and the frontmatter the configuration serves for that page', async () => {
    const front   = READING.find(visual => visual.page === 'index.md')!
    const cabinet = await opened(null, front.key)
    await after(DURATIONS.lead + DURATIONS.settle)
    const stood   = cabinet.find('.tm-cabinet-stage .tm-stood')
    expect([stood.attributes('data-page'), stood.attributes('data-front')]).toStrictEqual(['index.md', '{"front":"served"}'])
  })
})

describe('the sandbox’s drawers', () => {
  test('draws one drawer out at a time, a second press sliding it shut, as Escape does', async () => {
    const cabinet = await opened()
    const fronts  = cabinet.findAll('.tm-cabinet-front')
    await fronts[1]!.trigger('click')
    const second  = fronts.map(front => front.attributes('aria-expanded'))
    await fronts[1]!.trigger('click')
    const shut    = cabinet.findAll('.tm-cabinet-out').length
    await fronts[0]!.trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect([second.filter(state => state === 'true').length, second[1], shut, cabinet.findAll('.tm-cabinet-out').length])
      .toStrictEqual([1, 'true', 0, 0])
  })

  test('sets each visual’s picture in its tray from the markup its page renders, still and without its ids', async () => {
    const cabinet = await opened()
    const picture = cabinet.find(`[data-picture="${READING[0]!.key}"] > [data-visual]`)
    expect([picture.attributes('inert'), picture.find('#kept').exists(), picture.text()]).toStrictEqual(['', false, READING[0]!.key])
  })

  test.each([
    { replayed: null,     words: ['Replay'],           chips: ['Not replayed']     },
    { replayed: REPLAYED, words: ['Rebuild', 'Files'], chips: ['Matches', 'Same'] },
    {
      replayed : { ...REPLAYED, compared: null, release: null, tag: null },
      words    : ['Rebuild', 'Files'],
      chips    : ['Matches', 'Not compared']
    }
  ])('names what the last replay found in rows of the glass’s grid: $chips', async ({ chips, replayed, words }) => {
    const cabinet = await opened(replayed)
    const rows    = cabinet.findAll('.tm-stack-now .tm-cabinet-row').slice(-words.length)
    expect([rows.map(row => row.find('.tm-cabinet-word').text()), rows.map(row => row.find('.tm-chip-result').text())])
      .toStrictEqual([words, chips])
  })
})
