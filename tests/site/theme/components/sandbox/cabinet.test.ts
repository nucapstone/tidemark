// @vitest-environment happy-dom
import { flushPromises, mount }                 from '@vue/test-utils'
import { afterAll, describe, expect, onTestFinished, vi } from 'vitest'
import { defineComponent, h, inject }           from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {}, params: {} as Record<string, string>, provenance: undefined as unknown, sidebar: {} }))

vi.hoisted(() => vi.resetModules())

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
vi.mock('../../../../../docs/.vitepress/theme/components/openings/openings.tsx', async () => {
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

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.doUnmock('virtual:tidemark-placed.json')
  vi.doUnmock('../../../../../docs/.vitepress/theme/components/openings/openings.tsx')
  vi.resetModules()
})

import { DURATIONS } from '@tidemark/kit/drawing'
import {
  LIFTED,
  describedAs,
  liftedAt,
  nameOf,
  partNameOf,
  titlesOf
} from '../../../../../docs/.vitepress/lib/shared/sandbox/cabinet.ts'
import type { Replayed }                      from '../../../../../docs/.vitepress/lib/shared/sandbox/replay.ts'
import { Cabinet }                            from '../../../../../docs/.vitepress/theme/components/sandbox/cabinet.tsx'
import { after, asking, test }                from '../../../common/harness/mounting.ts'
import { DRAFTING, PUBLISHED, built, listed } from '../../../common/sandbox/built.ts'
import { SIDEBAR }                            from '../../../common/site/sidebar.ts'

Object.assign(site, { provenance: built, sidebar: SIDEBAR })

const READING = listed

/**
 * A replay whose every check passed and whose rebuild matched the release's
 * site in every file.
 */
const REPLAYED: Replayed = {
  checks   : {
    compare   : { command: 'compare', lines: [], passed: true },
    measure   : { command: 'measure', lines: [], passed: true },
    render    : { command: 'render', lines: [], passed: true },
    schedule  : { command: 'schedule', lines: [], passed: true },
    snapshots : { command: 'snapshots', lines: [], passed: true }
  },
  commit   : built.commit,
  compared : { differ: [], same: 230 },
  release  : '1.1.0',
  tag      : '1.1.0'
}

/**
 * The cabinet on a site that serves `replayed` beside the build, or answers
 * with a 404 where it is none, or with `reply` where one is given, on the page
 * the sandbox builds for the visual `lifted` names, or on its index.
 */
async function opened(replayed: Replayed | null = null, lifted?: string, reply?: Response) {
  site.params = lifted === undefined ? {} : { [LIFTED]: lifted }
  window.history.replaceState(null, '', lifted === undefined ? '/reproduce/sandbox/' : `/reproduce/sandbox/${lifted}`)
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(reply ?? new Response(replayed && JSON.stringify(replayed), { status: replayed ? 200 : 404 }))))
  const cabinet = mount(Cabinet, { attachTo: document.body })
  await flushPromises()
  return cabinet
}

describe('the sandbox’s cabinet', () => {
  test('stands a drawer for each part of the site holding a visual that reads data, the first drawn out', async () => {
    const cabinet = await opened()
    const fronts  = cabinet.findAll('button[aria-controls]')
    expect([fronts.length > 1, fronts[0]!.text(), fronts.map(front => front.attributes('aria-expanded')).indexOf('true')])
      .toStrictEqual([true, `The Front Page${READING.filter(visual => visual.page === 'index.md').length} visuals`, 0])
  })

  test('opens on the first visual, drawn on the glass beneath what it reads', async () => {
    const cabinet = await opened()
    expect([cabinet.find('.tm-stack-now [data-at]').text(), cabinet.find('[data-stage] .tm-stood').text()])
      .toStrictEqual([`01 of ${READING.length}`, READING[0]!.key])
  })

  test('lifts a visual pressed in its tray onto the glass, its place left marked and the address naming it', async () => {
    const cabinet = await opened()
    vi.spyOn(HTMLElement.prototype, 'animate').mockReturnValue(new EventTarget() as Animation)
    const piece = cabinet.findAll('button[aria-pressed]')[1]!
    await piece.trigger('click')
    await after(DURATIONS.lead + DURATIONS.settle)
    await flushPromises()
    expect([piece.attributes('aria-pressed'), location.pathname, cabinet.find('[data-stage] .tm-stood').text()])
      .toStrictEqual(['true', liftedAt(READING[1]!), READING[1]!.key])
  })

  test('raises no picture off the tray for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const cabinet = await opened()
    const animate = vi.spyOn(HTMLElement.prototype, 'animate')
    await cabinet.findAll('button[aria-pressed]')[1]!.trigger('click')
    expect(animate).not.toHaveBeenCalled()
  })

  test('opens with the visual its page lifts on the glass and its drawer drawn out', async () => {
    const last    = READING.at(-1)!
    const cabinet = await opened(null, last.key)
    await after(DURATIONS.lead + DURATIONS.settle)
    await flushPromises()
    expect([cabinet.find('[data-stage] .tm-stood').text(), cabinet.find('[data-out] button[aria-pressed=true]').exists()])
      .toStrictEqual([last.key, true])
  })

  test('draws a visual on the glass under its own page’s path and the frontmatter the configuration serves for that page', async () => {
    const front   = READING.find(visual => visual.page === 'index.md')!
    const cabinet = await opened(null, front.key)
    await after(DURATIONS.lead + DURATIONS.settle)
    const stood   = cabinet.find('[data-stage] .tm-stood')
    expect([stood.attributes('data-page'), stood.attributes('data-front')]).toStrictEqual(['index.md', '{"front":"served"}'])
  })
})

describe('the sandbox’s drawers', () => {
  test('draws one drawer out at a time, a second press sliding it shut, as Escape does', async () => {
    const cabinet = await opened()
    const fronts  = cabinet.findAll('button[aria-controls]')
    await fronts[1]!.trigger('click')
    const second  = fronts.map(front => front.attributes('aria-expanded'))
    await fronts[1]!.trigger('click')
    const shut    = cabinet.findAll('[data-out]').length
    await fronts[0]!.trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect([second.filter(state => state === 'true').length, second[1], shut, cabinet.findAll('[data-out]').length])
      .toStrictEqual([1, 'true', 0, 0])
  })

  test('reads a reply to replay.json that is not JSON as no replay, as a server’s HTML fallback would be', async () => {
    const cabinet = await opened(null, undefined, new Response('<!doctype html>', { headers: { 'content-type': 'text/html' }, status: 200 }))
    expect(cabinet.find('.tm-stack-now [data-chip=result]').text()).toBe('Not replayed')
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
    const rows    = cabinet.findAll('.tm-stack-now [data-row]').slice(-words.length)
    expect([rows.map(row => row.find('[data-word]').text()), rows.map(row => row.find('[data-chip=result]').text())])
      .toStrictEqual([words, chips])
  })
})

describe('the release the glass names', () => {
  test.each([
    { link: '/issues?q=',     provenance: DRAFTING,  word: 'Unreleased' },
    { link: '/releases/tag/', provenance: PUBLISHED, word: 'Release'    }
  ])('sets it as one chip linking $link beneath the word $word', async ({ link, provenance, word }) => {
    site.provenance = provenance
    onTestFinished(() => { site.provenance = built })
    const cabinet = await opened(null, 'ring')
    const row     = cabinet.findAll('.tm-stack-now [data-row]').find(each => each.find('[data-word]').text() === word)!
    expect(row.findAll('[data-chip=release]').map(chip => [chip.text(), chip.attributes('href')]))
      .toStrictEqual([[built.release, expect.stringContaining(link)]])
  })
})

describe('the cards in a drawer’s tray', () => {
  test('sets each visual’s picture in its tray as the tray copy of its card, at the card’s own width to height, described as the card describes itself', async () => {
    const cabinet = await opened()
    const first   = READING[0]!
    const card    = cabinet.find(`[data-picture="${first.key}"] > img`)
    const titles  = titlesOf(SIDEBAR)
    expect([card.attributes('src'), card.attributes('width'), card.attributes('height'), card.attributes('alt')]).toStrictEqual([
      `/reproduce/sandbox/${first.key}.webp`,
      '1200',
      '630',
      describedAs(nameOf(first, titles), partNameOf(first), first)
    ])
  })

  test('loads a drawer’s cards only once it draws out, and keeps them as it slides shut', async () => {
    const cabinet = await opened()
    const fronts  = cabinet.findAll('button[aria-controls]')
    const shown   = () => cabinet.findAll('[data-picture] > img').length
    const first   = shown()
    await fronts[1]!.trigger('click')
    const second  = shown()
    await fronts[1]!.trigger('click')
    const drawers = cabinet.findAll('section').map(drawer => drawer.findAll('[data-picture]').length)
    expect([first, second, shown()]).toStrictEqual([drawers[0], drawers[0]! + drawers[1]!, drawers[0]! + drawers[1]!])
  })
})
