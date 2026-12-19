// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h, nextTick }            from 'vue'
import { renderToString }         from 'vue/server-renderer'

import { Seals }            from '../../../../../docs/.vitepress/theme/components/credits/seals.tsx'
import type { Sealed }      from '../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { credited }         from '../../../common/front/front.ts'
import { overfineOn, test } from '../../../common/harness/mounting.ts'

/**
 * Each seal the Data overview sets beside its key, which names its case.
 */
const keyed = credited.seals.map(source => [source.key, source] as const)
/**
 * The seals as the Data overview sets them.
 */
const placed = (): VueWrapper => mount(Seals, { attachTo: document.body, props: { sealed: credited.seals } })

/**
 * The lines of the record a pressed seal sets out, each label beside the text
 * of its line, and each link's address beside its words.
 */
const lined = (record: Element): unknown[] => [
  [...record.querySelectorAll('dt')].slice(0, -1).map((label, at) =>
    [label.textContent, record.querySelectorAll('dd')[at]!.textContent]),
  [...record.querySelectorAll('a')].map(link => [link.getAttribute('href'), link.textContent])
]

/**
 * The license as the record names it, with its version where it carries one.
 */
const licensed = (source: Sealed): string => [source.license, source.version].filter(Boolean).join(' ')

/**
 * What the record's lines and links hold for `source`, the data's title over
 * its DOI where it has one and over its address where it has none.
 */
const expected = (source: Sealed): unknown[] => [
  [
    ['Data', `${source.title}${source.doi ? `doi${source.doi}` : source.link.replace('https://', '')}`],
    ['Creators', source.creators],
    ['Published', `${source.publisher}, ${source.year}`],
    ['License', `${licensed(source)}, ${source.term}`]
  ],
  [[source.link, source.title], [source.terms, licensed(source)]]
]

describe('the strip', () => {
  test('stands each seal over its short name, its rim reading its creators and year over its license', () => {
    expect(placed().findAll('button').map(seal => [
      seal.attributes('id'),
      seal.findAll('textPath').map(line => line.text()),
      seal.get('span').text()
    ])).toStrictEqual(credited.seals.map(source => [
      source.key,
      [`${source.over} · ${source.year}`.toUpperCase(), source.under.toUpperCase()],
      source.short
    ]))
  })

  test('stands two abreast where the strip runs narrow, each seal widening, and fills the core of the seal pressed', () => {
    const widget = placed()
    expect([
      widget.get('[role="tablist"]').classes('@max-520:grid-cols-2'),
      widget.get('button svg').classes('@max-520:size-132'),
      widget.get('button svg circle:nth-of-type(3)').classes('group-aria-selected/seal:fill-deep')
    ]).toStrictEqual([true, true, true])
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(placed())).toStrictEqual([])
  })
})

describe('the record', () => {
  test.each(keyed)('sets out what %s’s record holds once its seal is pressed', async (_, source) => {
    const widget = placed()
    const seal   = widget.get(`#${source.key}`)
    await seal.trigger('click')
    const shown = widget.get('[aria-live] .tm-stack-now').element
    expect([seal.attributes('aria-selected'), shown.querySelector('p')!.textContent, ...lined(shown)])
      .toStrictEqual(['true', source.short, ...expected(source)])
    expect([shown.querySelectorAll('dt')[4]!.textContent, shown.querySelectorAll('dd')[4]!.innerHTML])
      .toStrictEqual(['Changed', source.changed])
    expect([...shown.querySelectorAll('.rounded-pill')].map(chip => chip.textContent))
      .toStrictEqual([source.year, source.version].filter(Boolean))
  })

  test('opens the record of the seal the address’s hash names, as a caption links to it', async () => {
    const [, named] = credited.seals
    window.location.hash = `#${named!.key}`
    const widget = placed()
    await nextTick()
    expect([widget.get(`#${named!.key}`).attributes('aria-selected'), widget.get('.tm-stack-now p').text()])
      .toStrictEqual(['true', named!.short])
    window.location.hash = ''
  })

  test('sets out every record, none of them inert, on a page read before its script runs', async () => {
    const written = await renderToString(h(Seals, { sealed: credited.seals }))
    const holder  = document.createElement('div')
    holder.innerHTML = written
    const names   = [...holder.querySelectorAll('.tm-stack-layer [role="tabpanel"] > div > p')].map(name => name.textContent)
    expect([written.includes('inert'), names])
      .toStrictEqual([false, credited.seals.map(source => source.short)])
  })
})
