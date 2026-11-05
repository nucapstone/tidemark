// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi }                  from 'vitest'
import { h, nextTick }                           from 'vue'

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

import { DURATIONS, PAUSES } from '@tidemark/kit/drawing'

import { GLOSSARY }                           from '../../../../lib/glossary/entries.ts'
import { HOLDINGS, PUBLISHERS, holdingOf }    from '../../../../lib/shared/data/holdings.ts'
import * as clone                             from '../../../../lib/shared/data/clone.ts'
import { FreshClone }                         from '../../../../theme/components/data/clone.tsx'
import { cloned, overview }                   from '../../../common/front/front.ts'
import { after, overfineOn, reloading, test } from '../../../common/harness/mounting.ts'

reloading()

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
 * Waits for the stage to measure itself once the place reached has drawn, and
 * for the page to draw what it measured.
 */
async function measured(): Promise<void> {
  await nextTick()
  await nextTick()
}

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
 * Which step of how many the clone's foot names as shown.
 */
const countOf = (figure: VueWrapper): string | null =>
  figure.get('[role="group"]').element.previousElementSibling!.lastElementChild!.textContent

describe('the clone’s shelf', () => {
  test('stands every kind of data under its side’s instrument, the fetched before the shipped', () => {
    expect(placed().findAll('[data-tiles] > button').map(tile => tile.attributes('data-node')))
      .toStrictEqual(clone.CHAINS.flatMap(chain => chain.holdings.map(holding => holding.key)))
  })

  test('sets a chip out for every service, under the side it publishes for', () => {
    const figure = placed()
    expect(figure.findAll('[data-chips]').map(chips => [chips.attributes('data-chips'), chips.findAll('button').map(chip => chip.text())]))
      .toStrictEqual(clone.CHAINS.map(chain => [chain.side, chain.publishers.map(publisher => publisher.key)]))
  })

  test('stamps each kind of data as shipped or fetched', () => {
    expect(placed().findAll('[data-tiles] > button').map(tile => tile.get('.tm-stamp').text()))
      .toStrictEqual(clone.CHAINS.flatMap(chain => chain.holdings.map(holding => clone.CLONE.stamped[`${holding.ships}`])))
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
    const [holding] = HOLDINGS
    const card      = placed().findAll('.tm-card-well').find(one => one.get('span').text() === holding!.name)!
    expect([card.get('[data-link="page"]').attributes('href'), card.get('[data-link="page"]').text(), card.get('div + p').text()])
      .toStrictEqual([`/under/${holding!.page.replace(/\.md$/u, '')}`, holding!.title, `${holding!.holds}. ${holding!.held}.`.replaceAll('`', '')])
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
    await measured()
    expect(edgeOf(figure).attributes('data-side')).toBe('satellite')
    await nodeOf(figure, 'PO.DAAC').trigger('pointerenter')
    await measured()
    expect(edgeOf(figure).attributes('data-off')).toBe('')
  })
})

describe('the steps that fill the clone', () => {
  test('opens on the clone once every fetch has run, the earlier steps ticked', () => {
    const figure = placed()
    expect([countOf(figure), figure.findAll('[role="group"] button svg').length])
      .toStrictEqual([`Step ${clone.FETCHED.length + 1} of ${clone.FETCHED.length + 1}`, clone.FETCHED.length])
  })

  test('empties every place a fetch fills while a reader points at the step before any fetch', async () => {
    const figure = placed()
    await figure.get('[role="group"] button').trigger('pointerenter')
    expect(figure.findAll('[data-tiles] > [data-empty]').map(tile => tile.attributes('data-node'))).toStrictEqual(clone.FETCHED.map(one => one.key))
    expect(countOf(figure)).toBe(`Step 1 of ${clone.FETCHED.length + 1}`)
  })

  test('shows the step the keyboard’s focus stops on, and the step kept once it leaves', async () => {
    const figure = placed()
    await figure.get('[role="group"] button').trigger('focus')
    expect(countOf(figure)).toBe(`Step 1 of ${clone.FETCHED.length + 1}`)
    await figure.get('[role="group"] button').trigger('blur')
    await after(PAUSES.reach)
    expect(countOf(figure)).toBe(`Step ${clone.FETCHED.length + 1} of ${clone.FETCHED.length + 1}`)
  })

  test('goes back to the step kept a beat after the pointer leaves the stones', async () => {
    const figure = placed()
    await figure.get('[role="group"] button').trigger('pointerenter')
    await figure.get('[role="group"] button').trigger('pointerleave')
    await after(PAUSES.reach)
    expect(figure.findAll('[data-empty]')).toStrictEqual([])
  })

  test('keeps the clone at the step a reader presses', async () => {
    const figure = placed()
    await figure.get('[role="group"] button').trigger('click')
    await figure.get('[role="group"] button').trigger('pointerleave')
    await after(PAUSES.reach)
    expect([figure.get('[role="group"] button').attributes('aria-pressed'), countOf(figure)]).toStrictEqual(['true', `Step 1 of ${clone.FETCHED.length + 1}`])
  })
})

describe('filling the clone', () => {
  test('runs the wires of a place full while a fetch fills it, for as long as the fetch’s motion runs', async () => {
    const figure = placed()
    const [, first] = figure.findAll('[role="group"] button')
    await first!.trigger('click')
    await figure.findAll('[role="group"] button')[2]!.trigger('click')
    expect(figure.findAll('[data-filling]').length).toBeGreaterThan(0)
    await after(DURATIONS.travel)
    expect(figure.findAll('[data-filling]')).toStrictEqual([])
  })

  test('copies a step’s command with one press, and ticks the chip it copied', async () => {
    const figure = placed()
    const [copy] = figure.findAll('button[aria-label^="Copy"]')
    // The clipboard's permission is read once the figure mounts, and a press before it lands copies the legacy way.
    await flushPromises()
    await copy!.trigger('click')
    await flushPromises()
    expect(await navigator.clipboard.readText()).toBe(cloned.clone)
    expect(copy!.attributes('data-copied')).toBe('')
  })

  test('folds the section’s own words beneath the figure', () => {
    expect(placed().get('details').text()).toContain('The table.')
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(placed())).toStrictEqual([])
  })
})
