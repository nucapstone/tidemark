// @vitest-environment happy-dom
import { PAUSES } from '@tidemark/kit/drawing'
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h, nextTick } from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown> }))

/**
 * VitePress hands a component the page's data and the site's base only inside a
 * running site.
 */
vi.mock('vitepress', async original => ({
  ...(await original<object>()),
  useData: () => ({ frontmatter: { value: site.frontmatter } }),
  withBase: (path: string) => path
}))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
})

import { DEFERS, KIT_KEY } from '../../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { PieceCard } from '../../../../../../docs/.vitepress/theme/components/identity/kit/card.tsx'
import { KitCatalog } from '../../../../../../docs/.vitepress/theme/components/identity/kit/kit.tsx'
import {
  ENTRIES,
  PIECES,
  lineOf,
  pathsOf,
  pieceOf
} from '../../../../../../docs/.vitepress/theme/components/identity/kit/pieces.ts'
import { SCENED } from '../../../../../../docs/.vitepress/theme/components/identity/kit/scenes.ts'
import { after, test } from '../../../../common/harness/mounting.ts'

site.frontmatter[KIT_KEY] = {
  choice: ['.vitepress/theme/one.ts'],
  switch: ['.vitepress/theme/one.ts', '.vitepress/theme/two.ts']
}

/**
 * The page's includes as the region writes them: a paragraph naming each file
 * above the code block VitePress sets it in.
 */
const FILES = [...new Set(PIECES.flatMap(pathsOf))]
const included = () => FILES.flatMap(file => [h('p', [h('code', file)]), h('div', { title: file }, file)])

const placed = (component: object, props = {}, slot = included): VueWrapper =>
  mount(component, { attachTo: document.body, props, slots: { default: slot } })

/**
 * Where the site serves the region the page defers, which the block standing
 * in its place names.
 */
const HELD = 'assets/deferred/kit-sources.html'
const MARKUP = FILES.map(
  file => `<p><code>${file}</code></p><div title="${file}"><pre><code>${file}</code></pre></div>`
).join('')
const deferred = () => [h('div', { [DEFERS]: HELD })]

/**
 * Serves the page's includes as the build writes the region it defers, once
 * `served` settles.
 */
function serving(served: Promise<void> = Promise.resolve()) {
  const fetched = vi.fn<() => Promise<Response>>(async () => {
    await served
    return new Response(MARKUP)
  })
  vi.stubGlobal('fetch', fetched)
  return fetched
}

/**
 * The files the card shows, as the title each block naming one carries.
 */
const shownFiles = (card: VueWrapper): string[] =>
  card
    .findAll('div[title]')
    .filter(block => block.element.closest('[hidden]') === null)
    .map(block => block.attributes('title')!)

describe('the region the page defers', () => {
  test('fetches the region the page defers once a pointer rests on the card’s band, and shows only the shown piece’s files', async () => {
    const fetched = serving()
    const card = placed(PieceCard, { shown: 'switch' }, deferred)
    await card.find('section > button').trigger('pointerenter')
    await card.find('section > button').trigger('focus')
    await flushPromises()
    await card
      .findAll('button')
      .find(button => button.text().includes('Show the source'))!
      .trigger('click')
    await flushPromises()
    expect([fetched.mock.calls, card.find(`[${DEFERS}]`).exists(), shownFiles(card)]).toStrictEqual([
      [[`/${HELD}`]],
      false,
      pathsOf(pieceOf('switch'))
    ])
  })

  test('holds the source folded while the region the page defers is still on its way', async () => {
    serving(Promise.withResolvers<void>().promise)
    const card = placed(PieceCard, { shown: 'switch' }, deferred)
    await card.find('section > button').trigger('click')
    await card
      .findAll('button')
      .find(button => button.text().includes('Show the source'))!
      .trigger('click')
    await flushPromises()
    expect(card.find(`[${DEFERS}]`).element.closest('[hidden]')).not.toBeNull()
  })
})

describe('retrying the deferred source', () => {
  test.each([
    [503, MARKUP],
    [200, '<main>Not found</main>'],
    [200, `Unexpected text${MARKUP}`],
    [200, MARKUP.replace('<pre>', '<script></script><pre>')],
    [200, MARKUP.replace(FILES[0]!, 'another.ts')],
    [200, MARKUP.replace('<pre>', '<section>')],
    [200, MARKUP.replace(`<pre><code>${FILES[0]}`, '<pre><code>  ')],
    [200, MARKUP.replace('</code></pre>', '')],
    [200, MARKUP.slice(0, MARKUP.lastIndexOf('<pre><code>') + '<pre><code>'.length)],
    [200, MARKUP.slice(0, MARKUP.lastIndexOf('</code>') - 1)]
  ] as const)('keeps the placeholder after an invalid reply %# and retries', async (status, body) => {
    const fetched = serving()
    fetched.mockResolvedValueOnce(new Response(body, { status }))
    const card = placed(PieceCard, { shown: 'switch' }, deferred)
    const trigger = card.find('section > button')
    await trigger.trigger('pointerenter')
    await flushPromises()
    expect(card.find(`[${DEFERS}]`).exists()).toBe(true)
    await trigger.trigger('focus')
    await flushPromises()
    expect(card.find(`[${DEFERS}]`).exists()).toBe(false)
  })

  test('fetches the region the page defers again once a fetch has failed', async () => {
    const fetched = serving()
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const card = placed(PieceCard, { shown: 'switch' }, deferred)
    await card.find('section > button').trigger('pointerenter')
    await flushPromises()
    await card.find('section > button').trigger('focus')
    await card
      .findAll('button')
      .find(button => button.text().includes('Show the source'))!
      .trigger('click')
    await flushPromises()
    expect([fetched.mock.calls.length, shownFiles(card)]).toStrictEqual([2, pathsOf(pieceOf('switch'))])
  })
})

describe('disposing of a pending request', () => {
  test('ignores the response once the card has been disposed', async () => {
    const pending = Promise.withResolvers<Response>()
    serving().mockReturnValueOnce(pending.promise)
    const response = new Response(MARKUP)
    const read = vi.spyOn(response, 'text')
    const card = placed(PieceCard, { shown: 'switch' }, deferred)
    const held = card.find(`[${DEFERS}]`).element
    const replace = vi.spyOn(held, 'replaceWith')
    await card.find('section > button').trigger('pointerenter')
    card.unmount()
    pending.resolve(response)
    await flushPromises()
    expect(read).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })

  test('leaves the placeholder alone if the card closes while reading the body', async () => {
    const pending = Promise.withResolvers<string>()
    const response = new Response(MARKUP)
    const read = vi.spyOn(response, 'text').mockReturnValueOnce(pending.promise)
    serving().mockResolvedValueOnce(response)
    const card = placed(PieceCard, { shown: 'switch' }, deferred)
    const replace = vi.spyOn(card.find(`[${DEFERS}]`).element, 'replaceWith')
    await card.find('section > button').trigger('pointerenter')
    await flushPromises()
    expect(read).toHaveBeenCalledOnce()
    card.unmount()
    pending.resolve(MARKUP)
    await flushPromises()
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('the card beneath the walk', () => {
  test.each(PIECES.map(piece => [piece.key, piece] as const))(
    'shows only the files %s is written in once its source is asked for',
    async (_key, piece) => {
      const card = placed(PieceCard, { shown: piece.key })
      await card.find('section > button').trigger('click')
      await card
        .findAll('button')
        .find(button => button.text().includes('Show the source'))!
        .trigger('click')
      await nextTick()
      expect(shownFiles(card)).toStrictEqual(pathsOf(piece))
    }
  )

  test('opens on what the piece replaces, its examples, and the line taking it up, and folds again', async () => {
    const card = placed(PieceCard, { shown: 'switch' })
    const button = card.find('section > button')
    await button.trigger('click')
    expect([button.attributes('aria-expanded'), card.find('pre').text()]).toStrictEqual([
      'true',
      lineOf(pieceOf('switch'))
    ])
    expect(card.text()).toContain(pieceOf('switch').replaces)
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('false')
  })

  test.each([
    ['choice', '1'],
    ['switch', '2'],
    ['grip', '0']
  ])('counts the modules reading %s as %s', async (key, count) => {
    const card = placed(PieceCard, { shown: key })
    await nextTick()
    expect(card.find('[tabindex="0"]').text()).toContain(count)
  })
})

describe('the walk', () => {
  test('opens on the first piece and walks the whole kit with Back and Next, wrapping at either end', async () => {
    const walk = placed(KitCatalog)
    const [back, next] = walk.findAll('button.tm-button').slice(0, 2)
    const head = (): string => walk.find('.caps').text()
    expect(head()).toBe(`1 of ${PIECES.length} · ${ENTRIES.controls.name}`)
    await back!.trigger('click')
    expect(head()).toBe(`${PIECES.length} of ${PIECES.length} · ${ENTRIES[PIECES.at(-1)!.entry].name}`)
    await next!.trigger('click')
    await next!.trigger('click')
    expect(walk.find('section').attributes('aria-label')).toBe(PIECES[1]!.name)
  })
})

describe('reaching through the walk', () => {
  test('reads a piece out in the card while the pointer rests on it in the scene, and walks there on a press', async () => {
    const walk = placed(KitCatalog)
    const menu = walk.find('[data-piece="menu"]')
    const at = PIECES.findIndex(piece => piece.key === 'menu')
    await menu.trigger('pointerover')
    expect(walk.find('section').attributes('aria-label')).toBe(pieceOf('menu').name)
    await menu.trigger('pointerdown')
    await walk.find('figure > div:nth-of-type(3)').trigger('pointerleave')
    await after(PAUSES.reach)
    expect([walk.find('.caps').text(), walk.find('section').attributes('aria-label')]).toStrictEqual([
      `${at + 1} of ${PIECES.length} · ${ENTRIES.controls.name}`,
      pieceOf('menu').name
    ])
  })
})

describe('the cards the scenes open', () => {
  test('opens a gauge’s card on its mark, naming its place, and shuts it a beat after the focus leaves', async () => {
    placed(SCENED.chrome.examples.card!['On a Mark']!)
    const mark = document.querySelector<SVGElement>('g[tabindex="0"]')!
    mark.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    expect(document.querySelector('.tm-card-seated')?.textContent).toContain(mark.getAttribute('aria-label'))
    mark.dispatchEvent(new FocusEvent('blur'))
    await after(PAUSES.station)
    expect(document.querySelector('.tm-card-seated')).toBeNull()
  })

  test('lists each module reading a piece once the pointer rests on its count', async () => {
    const card = placed(PieceCard, { shown: 'switch' })
    await card.find('[tabindex="0"]').trigger('pointerenter')
    expect([...document.querySelectorAll('.tm-card-seated code')].map(path => path.textContent)).toStrictEqual([
      '.vitepress/theme/one.ts',
      '.vitepress/theme/two.ts'
    ])
  })
})
