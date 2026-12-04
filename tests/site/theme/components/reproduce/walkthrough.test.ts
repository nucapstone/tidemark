// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { defineComponent, h, markRaw }             from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown> }))

vi.hoisted(() => vi.resetModules())

/**
 * VitePress hands a component the reader's scheme, the page's title and data,
 * and the releases a replay rebuilds only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({
    frontmatter : { value: site.frontmatter },
    isDark      : { value: false },
    page        : { value: { title: 'Reproduce' } },
    theme       : {
      value: {
        replayable: [
          { bytes: 5.3e9, published: '2026-11-14T21:38:44Z', tag: '1.3.0' },
          { bytes: 5.1e9, published: '2026-11-07T20:38:35Z', tag: '1.2.0' }
        ]
      }
    }
  }),
  withBase: (path: string) => path
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { CHAINS, CLONE }       from '../../../../../docs/.vitepress/lib/shared/data/clone.ts'
import { WALKTHROUGH_KEY }     from '../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { Shelf }               from '../../../../../docs/.vitepress/theme/components/data/shelf.tsx'
import { LEGS }                from '../../../../../docs/.vitepress/theme/components/reproduce/steps.tsx'
import { Walkthrough }         from '../../../../../docs/.vitepress/theme/components/reproduce/walkthrough.tsx'
import { cloned, unpacking }   from '../../../common/front/front.ts'
import { after, seeing, test } from '../../../common/harness/mounting.ts'

site.frontmatter[WALKTHROUGH_KEY] = cloned

/**
 * The title the walkthrough's title card sets as its heading.
 */
const TITLE = 'Starting from Zero'

/**
 * A widget standing in for each drawing a step previews.
 */
const drawing = markRaw(defineComponent({ setup: () => () => h('div') }))

/**
 * The walkthrough, mounted on the page.
 */
const walked = (): VueWrapper =>
  mount(Walkthrough, {
    attachTo : document.body,
    props    : { title: TITLE, widgets: { heights: drawing, residuals: drawing, shelf: markRaw(Shelf) } }
  })

/**
 * The text of the last piece of each open step's body, its Next press
 * wherever a step follows.
 */
const feet = (shown: VueWrapper): string[] =>
  shown.findAll('[role="region"] > div').map(panel => panel.element.lastElementChild?.textContent ?? '')

/**
 * Each side's header in the split preview, the release's and then the
 * rebuild's.
 */
async function headers(): Promise<DOMWrapper<Element>[]> {
  return (await opened()).findAll('span:has(> [title^="127.0.0.1:"])')
}

/**
 * The walkthrough with every step open, once the page has drawn them.
 */
async function opened(): Promise<VueWrapper> {
  const shown = walked()
  for (const head of shown.findAll('[aria-controls]')) (head.element as HTMLElement).click()
  await after(0)
  return shown
}

describe('the walkthrough', () => {
  test('titles its chart with the page’s section over its own name, as the page’s one heading', () => {
    const titled = walked().find('header hgroup')
    expect([titled.find('p').text(), titled.find('h1').text()]).toStrictEqual(['Reproduce', TITLE])
  })

  test('opens on the first step every machine runs', () => {
    expect(walked().findAll('[aria-expanded="true"]').map(head => head.text())).toStrictEqual([
      expect.stringContaining(LEGS[1]!('1.3.0').title)
    ])
  })

  test('ends every open step on its Next press, the last step on none', async () => {
    const shown = await opened()
    const titles = LEGS.map(leg => leg('1.3.0').title)
    expect(feet(shown)).toStrictEqual([
      ...titles.slice(1).map(title => `Next${title}`),
      expect.not.stringMatching(/^Next/u)
    ])
  })

  test('opens a step at a press on its buoy', async () => {
    const shown = walked()
    await shown.findAll('li > span')[3]!.trigger('click')
    expect(shown.find('[aria-expanded="true"]').attributes('aria-controls')).toMatch(/-panel-3$/u)
  })

  test('replays the release its menu picks in every step that names one', async () => {
    const shown = await opened()
    await shown.findComponent({ name: 'Menu' }).vm.$emit('update:picked', '1.2.0')
    expect([shown.text().includes('mise replay 1.2.0'), shown.text().includes('mise replay 1.3.0')])
      .toStrictEqual([true, false])
  })

  test('opens the step after an open one at its Next press', async () => {
    const shown = walked()
    await shown.find('[role="region"] button.group').trigger('click')
    expect(shown.find('[aria-expanded="true"]').attributes('aria-controls')).toMatch(/-panel-2$/u)
  })

  test('names each site a step opens by its full address', async () => {
    const links = (await opened()).findAll('a[href^="http://127.0.0.1:"]')
    expect(links.map(link => [link.attributes('href'), link.get('span').text()])).toStrictEqual([
      ['http://127.0.0.1:4173', '127.0.0.1:4173'],
      ['http://127.0.0.1:4174', '127.0.0.1:4174'],
      ['http://127.0.0.1:4174/reproduce/sandbox/', '127.0.0.1:4174']
    ])
  })
})

describe('the split preview', () => {
  test('heads each side with its name and its port alone, the full address as the port’s title', async () => {
    expect((await headers()).map(head => Array.from(head.element.children, part => [
      part.textContent, part.getAttribute('title')
    ]))).toStrictEqual([
      [['Release 1.3.0', null], [':4173', '127.0.0.1:4173']],
      [['The rebuild', null], [':4174', '127.0.0.1:4174']]
    ])
  })

  test('sets each header’s name and port in one row, wrapping neither the row nor the name', async () => {
    expect((await headers()).map(head => [
      head.classes().filter(name => /block|flex|grid/u.test(name)),
      head.get('.caps > span').classes('whitespace-nowrap')
    ])).toStrictEqual([[['flex'], true], [['flex'], true]])
  })

  test('positions each port relative to its place in the header', async () => {
    expect((await headers()).map(head => head.get('[title]').classes('relative'))).toStrictEqual([true, true])
  })
})

describe('an open step’s panel', () => {
  test('sets Next under the words column and the preview across both rows, so the words end where Next does', async () => {
    const shown = await opened()
    const [panel] = shown.findAll('[role="region"] > div')
    const [prose, figure, next] = Array.from(panel!.element.children, child => child.classList)
    expect([
      panel!.classes('@min-1000:grid-rows-banded'),
      prose!.contains('@min-1000:grid-cols-1'),
      figure!.contains('@min-1000:row-span-2'), figure!.contains('@min-1000:col-2'),
      next!.contains('@min-1000:col-start-1'), next!.contains('@min-1000:col-span-1')
    ]).toStrictEqual([true, true, true, true, true, true])
  })
})

describe('the replay’s seed', () => {
  test('seeds the replay with every tar the release pins unpacked into the clone, every place filled', async () => {
    const shown = await opened()
    expect([shown.text(), shown.get('[data-shelf]').findAll('[data-empty]')]).toStrictEqual([
      expect.stringContaining(`${unpacking.count} of ${unpacking.count} tars unpacked`), []
    ])
  })

  test('lights its tars in the clone’s order once seen, filling each place as they light, those off the shelf too', async () => {
    const see   = seeing()
    const shown = await opened()
    const lit   = () => shown.findAll('span[title$=".tar.zst"]').map(one => [one.attributes('title'), one.attributes('data-done') === ''])
    await see(true)
    expect(lit()).toStrictEqual(unpacking.tars.map(tar => [tar.asset, false]))
    await after(unpacking.pace.beat)
    expect([lit(), shown.get('[data-shelf] [data-node="series"] .tm-stamp').text()]).toStrictEqual([
      unpacking.tars.map((tar, index) => [tar.asset, index === 0]),
      `${Math.round(unpacking.shares(1).series! * 100)}% unpacked`
    ])
    await after(unpacking.pace.beat * unpacking.total)
    expect(lit()).toStrictEqual(unpacking.tars.map(tar => [tar.asset, true]))
  })

  test('draws the seed’s tars with no press and its clone inert, so no control there does nothing', async () => {
    const shown = await opened()
    expect([
      shown.findAll('button[title$=".tar.zst"]').length,
      shown.findAll('button').filter(one => one.text() === 'Unpack again'),
      shown.find('[inert] [data-shelf]').exists()
    ]).toStrictEqual([0, [], true])
  })

  test('stamps each place a fetch fills as unpacked from the release', async () => {
    const shown = await opened()
    expect(shown.findAll('[data-tiles] > button .tm-stamp').map(one => one.text()))
      .toStrictEqual(CHAINS.flatMap(chain => chain.holdings.map(holding => CLONE.unpacked[`${holding.ships}`])))
  })
})
