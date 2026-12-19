// @vitest-environment happy-dom
import { PAUSES }                                            from '@tidemark/kit/drawing'
import { DOMWrapper, type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { afterAll, describe, expect, vi }                    from 'vitest'
import { h, nextTick }                                       from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown> }))

/**
 * VitePress hands a component the page's data and the site's base only inside a
 * running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({ frontmatter: { value: site.frontmatter } }),
  withBase : (path: string) => path
}))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
})

import { DEFERS, KIT_KEY }                                 from '../../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { PieceCard }                                       from '../../../../../../docs/.vitepress/theme/components/identity/kit/card.tsx'
import { KitCatalog }                                      from '../../../../../../docs/.vitepress/theme/components/identity/kit/kit.tsx'
import { ENTRIES, KEYS, PIECES, lineOf, pathsOf, pieceOf } from '../../../../../../docs/.vitepress/theme/components/identity/kit/pieces.ts'
import { SCENED }                                          from '../../../../../../docs/.vitepress/theme/components/identity/kit/scenes.ts'
import { after, asking, frames, test }                     from '../../../../common/harness/mounting.ts'

site.frontmatter[KIT_KEY] = { choice: ['.vitepress/theme/one.ts'], switch: ['.vitepress/theme/one.ts', '.vitepress/theme/two.ts'] }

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
const HELD     = 'assets/deferred/kit-sources.html'
const deferred = () => [h('div', { [DEFERS]: HELD })]

/**
 * Serves the page's includes as the build writes the region it defers, once
 * `served` settles.
 */
function serving(served: Promise<void> = Promise.resolve()) {
  const markup = FILES.map(file => `<p><code>${file}</code></p><div title="${file}">${file}</div>`).join('')
  const fetched = vi.fn<() => Promise<Response>>(async () => { await served; return new Response(markup) })
  vi.stubGlobal('fetch', fetched)
  return fetched
}

/**
 * The files the card shows, as the title each block naming one carries.
 */
const shownFiles = (card: VueWrapper): string[] => card.findAll('div[title]')
  .filter(block => block.element.closest('[hidden]') === null).map(block => block.attributes('title')!)

describe('the examples the catalog sets out', () => {
  test.each(PIECES.map(piece => [piece.key, piece] as const))('draws every example %s declares and none it does not', (_key, piece) => {
    expect(Object.keys(SCENED[piece.entry].examples[piece.key]!).toSorted())
      .toStrictEqual(piece.examples.map(example => example.name).toSorted())
  })

  test.each(KEYS)('draws no example for a piece %s does not declare', (entry) => {
    expect(Object.keys(SCENED[entry].examples).toSorted()).toStrictEqual(ENTRIES[entry].pieces.map(piece => piece.key).toSorted())
  })

  test.each(KEYS)('sets every piece of %s in its scene, each in an element naming it', (entry) => {
    const scene = placed(SCENED[entry].scene)
    expect(scene.findAll('[data-piece]').map(part => part.attributes('data-piece')).toSorted())
      .toStrictEqual(ENTRIES[entry].pieces.map(piece => piece.key).toSorted())
  })
})

/**
 * Every example and every scene the catalog sets out, under its piece's key
 * and its own name or under its entry's.
 */
const DRAWN = [
  ...PIECES.flatMap(piece => piece.examples.map(example => [`${piece.key}: ${example.name}`, SCENED[piece.entry].examples[piece.key]![example.name]!] as const)),
  ...KEYS.map(entry => [`the ${entry} scene`, SCENED[entry].scene] as const)
]

describe('each example and scene at work', () => {
  // The frame requested ahead of the presses is the one the clock runs where no press requests one.
  test.each(DRAWN)('changes %s by each button it sets, and stands still where it sets none', async (_name, drawn) => {
    await asking('reduce')
    const shown   = placed(drawn)
    const buttons = shown.findAll('button.tm-button')
    await after(1200)
    const before  = shown.html()
    requestAnimationFrame(() => null)
    await Promise.all(buttons.map(button => button.trigger('click')))
    frames(1.2)
    await after(1200)
    expect(shown.html() !== before).toBe(buttons.length > 0)
  })
})

describe('the region the page defers', () => {
  test('fetches the region the page defers once a pointer rests on the card’s band, and shows only the shown piece’s files', async () => {
    const fetched = serving()
    const card    = placed(PieceCard, { shown: 'switch' }, deferred)
    await card.find('section > button').trigger('pointerenter')
    await card.find('section > button').trigger('focus')
    await flushPromises()
    await card.findAll('button').find(button => button.text().includes('Show the source'))!.trigger('click')
    await flushPromises()
    expect([fetched.mock.calls, card.find(`[${DEFERS}]`).exists(), shownFiles(card)])
      .toStrictEqual([[[`/${HELD}`]], false, pathsOf(pieceOf('switch'))])
  })

  test('holds the source folded while the region the page defers is still on its way', async () => {
    serving(Promise.withResolvers<void>().promise)
    const card = placed(PieceCard, { shown: 'switch' }, deferred)
    await card.find('section > button').trigger('click')
    await card.findAll('button').find(button => button.text().includes('Show the source'))!.trigger('click')
    await flushPromises()
    expect(card.find(`[${DEFERS}]`).element.closest('[hidden]')).not.toBeNull()
  })

  test('fetches the region the page defers again once a fetch has failed', async () => {
    const fetched = serving()
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const card    = placed(PieceCard, { shown: 'switch' }, deferred)
    await card.find('section > button').trigger('pointerenter')
    await flushPromises()
    await card.find('section > button').trigger('focus')
    await card.findAll('button').find(button => button.text().includes('Show the source'))!.trigger('click')
    await flushPromises()
    expect([fetched.mock.calls.length, shownFiles(card)]).toStrictEqual([2, pathsOf(pieceOf('switch'))])
  })
})

describe('the card beneath the walk', () => {
  test.each(PIECES.map(piece => [piece.key, piece] as const))('shows only the files %s is written in once its source is asked for', async (_key, piece) => {
    const card = placed(PieceCard, { shown: piece.key })
    await card.find('section > button').trigger('click')
    await card.findAll('button').find(button => button.text().includes('Show the source'))!.trigger('click')
    await nextTick()
    expect(shownFiles(card)).toStrictEqual(pathsOf(piece))
  })

  test('opens on what the piece replaces, its examples, and the line taking it up, and folds again', async () => {
    const card   = placed(PieceCard, { shown: 'switch' })
    const button = card.find('section > button')
    await button.trigger('click')
    expect([button.attributes('aria-expanded'), card.find('pre').text()]).toStrictEqual(['true', lineOf(pieceOf('switch'))])
    expect(card.text()).toContain(pieceOf('switch').replaces)
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('false')
  })

  test.each([['choice', '1'], ['switch', '2'], ['grip', '0']])('counts the modules reading %s as %s', async (key, count) => {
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
    const walk  = placed(KitCatalog)
    const menu  = walk.find('[data-piece="menu"]')
    const at    = PIECES.findIndex(piece => piece.key === 'menu')
    await menu.trigger('pointerover')
    expect(walk.find('section').attributes('aria-label')).toBe(pieceOf('menu').name)
    await menu.trigger('pointerdown')
    await walk.find('figure > div:nth-of-type(3)').trigger('pointerleave')
    await after(PAUSES.reach)
    expect([walk.find('.caps').text(), walk.find('section').attributes('aria-label')])
      .toStrictEqual([`${at + 1} of ${PIECES.length} · ${ENTRIES.controls.name}`, pieceOf('menu').name])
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
    expect([...document.querySelectorAll('.tm-card-seated code')].map(path => path.textContent))
      .toStrictEqual(['.vitepress/theme/one.ts', '.vitepress/theme/two.ts'])
  })
})

describe('the radius the controls scene rings', () => {
  test.each([[100, '33 km'], [260, '60 km'], [-40, '5 km']])('sets the radius from a press at %s px along a 200 px track', async (x, said) => {
    const grip  = placed(SCENED.controls.examples.grip!['A Radius']!)
    const track = grip.find('[role="slider"]').element.parentElement!
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 8))
    track.setPointerCapture = () => null
    await new DOMWrapper(track).trigger('pointerdown', { button: 0, clientX: x, pointerId: 1 })
    expect(grip.find('code').text()).toBe(said)
  })
})

describe('interactive Zag kit examples', () => {
  test('toggles KeyFold, filters and toggles FilterGauges, and opens and closes ModalSheet', async () => {
    const fold = placed(SCENED.controls.examples.collapsible!['A Key Fold']!)
    await fold.get('button').trigger('click')
    expect(fold.get('button').text()).toBe('Hide note')

    const picker = placed(SCENED.controls.examples.combobox!['Filter Gauges']!)
    await picker.get('[data-value="Portland"]').trigger('click')
    await picker.get('[data-value="Bar Harbor"]').trigger('click')
    expect([
      picker.get('[data-value="Portland"]').attributes('aria-selected'),
      picker.get('[data-value="Bar Harbor"]').attributes('aria-selected')
    ]).toStrictEqual([undefined, 'true'])

    const modal = placed(SCENED.controls.examples.dialog!['A Modal Sheet']!)
    await modal.get('button').trigger('click')
    expect([modal.get('button').text(), modal.find('[role="dialog"]').exists()]).toStrictEqual(['Close dialog', true])
    await modal.get('[role="dialog"] button').trigger('click')
    expect(modal.find('[role="dialog"]').exists()).toBe(false)
  })
})

