// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount, renderToString } from '@vue/test-utils'
import { afterAll, describe, expect, vi }                        from 'vitest'
import { h }                                                     from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown> }))

/**
 * VitePress hands a component the page's data only inside a running site, and
 * resolves an address against the site's own base only inside a build.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({ frontmatter: { value: site.frontmatter } }),
  withBase : (path: string) => `/under${path}`
}))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
})

import { DURATIONS, PAUSES } from '@tidemark/kit/drawing'

import { GLOSSARY }                                from '../../../../../docs/.vitepress/lib/glossary/entries.ts'
import { HOLDINGS, PUBLISHERS, holdingOf }         from '../../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import * as clone                                  from '../../../../../docs/.vitepress/lib/shared/data/clone.ts'
import { FreshClone }                              from '../../../../../docs/.vitepress/theme/components/data/clone.tsx'
import { cloned, overview, unpacking }             from '../../../common/front/front.ts'
import { after, asking, holding, overfineOn, seeing, test } from '../../../common/harness/mounting.ts'

Object.assign(site.frontmatter, overview)

/**
 * The figure on the page itself, over the words its section folds beneath it.
 */
const placed = (): VueWrapper => mount(FreshClone, { attachTo: document.body, slots: { default: () => [h('p', 'The table.')] } })

/**
 * What the card sunk into the clone shows now.
 */
const showing = (figure: VueWrapper) => figure.get('[aria-live] .tm-stack-now')

/**
 * The tile or the chip a reader reaches for `key`.
 */
const nodeOf = (figure: VueWrapper, key: string) => figure.get(`[data-node="${key}"]`)

/**
 * The hue along the card's top edge, the first part of the hollow beneath the
 * tiles.
 */
const edgeOf = (figure: VueWrapper) => figure.get('[data-tiles] + div > span')

/**
 * How many of the tars the strip at the clone's foot says have unpacked.
 */
const noteOf = (figure: VueWrapper): string =>
  figure.findAll('span').map(one => one.text()).find(text => /^\d+ of \d+ tars unpacked$/u.test(text))!

/**
 * The places a fetch fills that the clone shows empty.
 */
const emptied = (figure: VueWrapper): (string | undefined)[] =>
  figure.findAll('[data-tiles] > [data-empty]').map(tile => tile.attributes('data-node'))

/**
 * The press on each tar of the strip, in its order.
 */
const tarsOn = (figure: VueWrapper) => figure.findAll('button[title$=".tar.zst"]')

/**
 * The strip's own press, which unpacks every tar again.
 */
const again = (figure: VueWrapper) => figure.findAll('button').find(one => one.text() === 'Unpack again')!

/**
 * The tars of the strip not yet lit, those off the shelf included.
 */
const unlit = (figure: VueWrapper) => tarsOn(figure).filter(one => one.attributes('data-done') === undefined)

describe('the clone’s shelf', () => {
  test('stands every kind of data under its side’s instrument, the fetched before the shipped', () => {
    expect(placed().findAll('[data-tiles] > button').map(tile => tile.attributes('data-node')))
      .toStrictEqual(clone.CHAINS.flatMap(chain => chain.holdings.map(kind => kind.key)))
  })

  test('sets a chip out for every service, under the side it publishes for', () => {
    const figure = placed()
    expect(figure.findAll('[data-chips]').map(chips => [chips.attributes('data-chips'), chips.findAll('button').map(chip => chip.text())]))
      .toStrictEqual(clone.CHAINS.map(chain => [chain.side, chain.publishers.map(publisher => publisher.key)]))
  })

  test('stamps each kind of data as shipped or fetched', () => {
    expect(placed().findAll('[data-tiles] > button').map(tile => tile.get('.tm-stamp').text()))
      .toStrictEqual(clone.CHAINS.flatMap(chain => chain.holdings.map(kind => clone.CLONE.stamped[`${kind.ships}`])))
  })

  test('shows the first kind a fetch fills on the card at rest', () => {
    expect(showing(placed()).get('span').text()).toBe(clone.FETCHED[0]!.name)
  })
})

describe('reaching a place or a service', () => {
  test.each([...clone.RUNS.keys()])('shows %s on the card while a reader points at it, then lets it go', async key => {
    const figure = placed()
    await nodeOf(figure, key).trigger('pointerenter')
    const block = document.createElement('div')
    block.innerHTML = cloned.blocks[key]!
    expect(showing(figure).get('[data-code]').element.innerHTML).toBe(block.innerHTML)
    await nodeOf(figure, key).trigger('pointerleave')
    await after(PAUSES.reach)
    expect(showing(figure).get('span').text()).toBe(clone.FETCHED[0]!.name)
  })

  test('keeps the place a reader presses on the card', async () => {
    const figure = placed()
    await nodeOf(figure, 'schedule').trigger('click')
    expect([nodeOf(figure, 'schedule').attributes('aria-pressed'), showing(figure).get('span').text()])
      .toStrictEqual(['true', holdingOf('schedule').name])
  })

  test('lights what a place is built from and dims the rest while a reader reaches it', async () => {
    const figure = placed()
    await nodeOf(figure, 'series').trigger('focus')
    expect(figure.findAll('[data-node]:not([data-dim])').map(node => node.attributes('data-node')))
      .toStrictEqual([...holdingOf('series').built, 'series'])
    await nodeOf(figure, 'series').trigger('blur')
    await after(PAUSES.reach)
    expect(figure.findAll('[data-dim]')).toStrictEqual([])
  })

  test('lights what is built from a service while a reader reaches it', async () => {
    const figure = placed()
    await nodeOf(figure, 'PO.DAAC').trigger('pointerenter')
    expect(figure.findAll('[data-node]:not([data-dim])').map(node => node.attributes('data-node')))
      .toStrictEqual(['PO.DAAC', 'passes'])
  })
})

describe('the clone’s cards', () => {
  test('describes a kind of data by what it holds and how a clone holds it, leading to the page explaining it', () => {
    const [kind] = HOLDINGS
    const card    = placed().findAll('.tm-card-well').find(one => one.get('span').text() === kind!.name)!
    expect([card.get('[data-link="page"]').attributes('href'), card.get('[data-link="page"]').text(), card.get('div + p').text()])
      .toStrictEqual([`/under/${kind!.page.replace(/\.md$/u, '')}`, kind!.title, `${kind!.holds}. ${kind!.held}.`.replaceAll('`', '')])
  })

  test.each(PUBLISHERS.map(publisher => [publisher.key, publisher] as const))('describes %s in the glossary’s words beside what its data becomes, linking out to it', (key, publisher) => {
    const card       = placed().findAll('.tm-card-well')[HOLDINGS.length + PUBLISHERS.indexOf(publisher)]!
    const { source } = GLOSSARY[key]!
    expect([card.get('[data-link="service"]').attributes('href'), card.get('[data-link="service"]').attributes('target'), card.get('div + p').text()])
      .toStrictEqual([source!.url, '_blank', `${GLOSSARY[key]!.definition} ${clone.feeds(publisher)}`])
  })

  test('sets its card under the edge of the tile it describes, and no edge under a service', async () => {
    const figure = placed()
    await nodeOf(figure, 'passes').trigger('pointerenter')
    await flushPromises()
    expect(edgeOf(figure).attributes('data-side')).toBe('satellite')
    await nodeOf(figure, 'PO.DAAC').trigger('pointerenter')
    await flushPromises()
    expect(edgeOf(figure).attributes('data-off')).toBe('')
  })
})

describe('unpacking the clone once seen', () => {
  test('opens with every tar lit and every place filled, as a page without script shows it', () => {
    const figure = placed()
    expect([noteOf(figure), emptied(figure)])
      .toStrictEqual([`${unpacking.count} of ${unpacking.count} tars unpacked`, []])
  })

  test('empties every place a fetch fills once a reader first sees the figure', async () => {
    const see    = seeing()
    const figure = placed()
    await see(true)
    expect([noteOf(figure), emptied(figure)])
      .toStrictEqual([`0 of ${unpacking.count} tars unpacked`, clone.FETCHED.map(one => one.key)])
  })

  test('fills a place as its tars light, stamping how much of it has unpacked', async () => {
    const see    = seeing()
    const figure = placed()
    await see(true)
    await after(unpacking.pace.beat)
    const share = unpacking.shares(1)[clone.FETCHED[0]!.key]!
    expect(nodeOf(figure, clone.FETCHED[0]!.key).get('.tm-stamp').text())
      .toBe(`${Math.round(share * 100)}% unpacked`)
  })

  test('runs the wires of a place full while its tars unpack, and stills them once the unpack ends', async () => {
    const see    = seeing()
    const figure = placed()
    await see(true)
    await after(unpacking.pace.beat)
    expect(figure.findAll('[data-filling]').length).toBeGreaterThan(0)
    await after(unpacking.pace.beat * unpacking.total)
    await after(DURATIONS.travel)
    expect(figure.findAll('[data-filling]')).toStrictEqual([])
  })

  test('ends with every tar lit, those off the shelf too, and every place filled', async () => {
    const see    = seeing()
    const figure = placed()
    await see(true)
    await after(unpacking.pace.beat * unpacking.total)
    expect([unlit(figure), emptied(figure)]).toStrictEqual([[], []])
  })
})

describe('a place partway unpacked', () => {
  test('draws as much of its well as its tars have unpacked, over a bar as long', async () => {
    const see    = seeing()
    const figure = placed()
    await see(true)
    await after(unpacking.pace.beat)
    const key   = clone.FETCHED[0]!.key
    const share = unpacking.shares(1)[key]!
    const well  = nodeOf(figure, key).get('[data-well]')
    expect([well.get('[aria-hidden="true"]').attributes('style'), well.find('[style*="scaleX"]').attributes('style')])
      .toStrictEqual([`clip-path: inset(0 ${((1 - share) * 100).toFixed(1)}% 0 0);`, `transform: scaleX(${share.toFixed(3)});`])
  })
})

describe('seeing the figure again', () => {
  test('plays only the first time a reader sees the figure, leaving no timer once it ends', async () => {
    const see    = seeing()
    const figure = placed()
    await see(true)
    await after(unpacking.pace.beat * unpacking.total)
    await after(DURATIONS.travel)
    const timers = vi.getTimerCount()
    await see(false)
    await see(true)
    await after(unpacking.pace.beat)
    expect([noteOf(figure), timers]).toStrictEqual([`${unpacking.count} of ${unpacking.count} tars unpacked`, 0])
  })
})

describe('pressing the strip', () => {
  test('unpacks a pressed tar and every tar after it again, ending with every tar lit', async () => {
    const figure = placed()
    const at     = unpacking.tars.findIndex(one => one.place === clone.FETCHED[1]!.key)
    await tarsOn(figure)[at]!.trigger('click')
    expect([tarsOn(figure).map(one => one.attributes('data-done') === ''), emptied(figure)])
      .toStrictEqual([unpacking.tars.map((_, index) => index < at), [clone.FETCHED[1]!.key]])
    await after(unpacking.pace.beat * (unpacking.total - unpacking.starts[at]!))
    expect(noteOf(figure)).toBe(`${unpacking.count} of ${unpacking.count} tars unpacked`)
  })

  test('unpacks every tar again on the strip’s own press', async () => {
    const figure = placed()
    await again(figure).trigger('click')
    expect(noteOf(figure)).toBe(`0 of ${unpacking.count} tars unpacked`)
  })
})

describe('holding the site’s drawings', () => {
  test.each([
    { by: 'the reader’s switch', pause: () => holding() }, { by: 'a preference for reduced motion', pause: () => asking('reduce') }
  ])('steps a press at once to the pressed tar’s state while $by pauses the drawings', async ({ pause }) => {
    const figure = placed()
    await pause()
    const at = unpacking.tars.findIndex(one => one.place === clone.FETCHED[1]!.key)
    await tarsOn(figure)[at]!.trigger('click')
    const pressed = [tarsOn(figure).map(one => one.attributes('data-done') === ''), noteOf(figure), vi.getTimerCount()]
    await again(figure).trigger('click')
    expect([pressed, tarsOn(figure).map(one => one.attributes('data-done') === ''), vi.getTimerCount()]).toStrictEqual([
      [unpacking.tars.map((_, index) => index <= at), `${unpacking.unpacked(unpacking.starts[at]! + unpacking.beats[at]!)} of ${unpacking.count} tars unpacked`, 0],
      unpacking.tars.map((_, index) => index === 0), 0
    ])
  })

  test('unpacks each press as before once the drawings play again', async () => {
    const figure = placed()
    await holding()
    await holding(false)
    await again(figure).trigger('click')
    expect(noteOf(figure)).toBe(`0 of ${unpacking.count} tars unpacked`)
  })

  test('renders every press for the server whatever the reader prefers, so the page hydrates as it was rendered', async () => {
    await asking('reduce')
    const rendered = await renderToString(FreshClone)
    expect([/<button[^>]*title="[^"]+\.tar\.zst"/u.test(rendered), rendered.includes('Unpack again')]).toStrictEqual([true, true])
  })

  test('keeps every tar lit, those off the shelf too, and every place filled once seen while the site’s drawings hold', async () => {
    await asking('reduce')
    const see    = seeing()
    const figure = placed()
    await see(true)
    expect([unlit(figure), emptied(figure)]).toStrictEqual([[], []])
  })

  test('fills every place at once when the site’s drawings come to hold partway through', async () => {
    const see    = seeing()
    const figure = placed()
    await see(true)
    await after(unpacking.pace.beat)
    await asking('reduce')
    expect([noteOf(figure), emptied(figure)])
      .toStrictEqual([`${unpacking.count} of ${unpacking.count} tars unpacked`, []])
  })
})

describe('the figure', () => {
  test('folds the section’s own words beneath the figure', () => {
    expect(placed().get('details').text()).toContain('The table.')
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(placed())).toStrictEqual([])
  })
})
