// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi }                  from 'vitest'
import { h }                                     from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown> }))

/**
 * VitePress hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({ frontmatter: { value: site.frontmatter } })
}))

import { PAUSES } from '@tidemark/kit/drawing'

import { Credits }                           from '../../../../theme/components/credits/credits.tsx'
import { POSTERS }                           from '../../../../theme/components/credits/posters.ts'
import { credited, overview }                from '../../../common/front/front.ts'
import { after, focusing, overfineOn, test } from '../../../common/harness/mounting.ts'

Object.assign(site.frontmatter, overview)

/**
 * The widget on the page itself, over the list of notices and the offer its
 * region holds.
 */
const placed = (): VueWrapper => mount(Credits, {
  attachTo : document.body,
  slots    : { default: () => [h('ul', [h('li', 'Every notice.')]), h('p', 'The offer.')] }
})

/**
 * The sources a reader presses, in the order the wall sets them.
 */
const grouped = Map.groupBy(credited.sources, source => source.kind)
const ordered = credited.kinds.flatMap(kind => grouped.get(kind) ?? [])

/**
 * The poster of the kind at `at` on the wall.
 */
const posterAt = (widget: VueWrapper, at: number) => widget.findAll('[aria-hidden="true"][style*="grid-area"]')[at]!

/**
 * The run of one poster's motion, whose `finished` the test settles, and
 * which stands in the middle of its second pass when let go.
 */
function running(): { run: Animation, settle: () => void } {
  const { promise, resolve } = Promise.withResolvers<Animation>()
  const effect = { getComputedTiming: () => ({ currentIteration: 1.4 }), updateTiming: vi.fn<(timing?: OptionalEffectTiming) => void>() }
  const run    = { effect, finished: promise } as unknown as Animation
  vi.spyOn(Element.prototype, 'getAnimations').mockReturnValue([run])
  return { run, settle: () => { resolve(run) } }
}

/**
 * `html` as the page writes it back once set inside `holder`, its quotation
 * marks bare and each empty element closed.
 */
function asShown(html: string, holder: Element = document.createElement('p')): string {
  holder.innerHTML = html
  return holder.innerHTML
}

/**
 * The iterations each call set on the run, in order.
 */
const timed = (run: Animation): unknown[] =>
  vi.mocked(run.effect!.updateTiming).mock.calls.map(([timing]) => timing!.iterations)

describe('the wall', () => {
  test('heads each kind’s sources with the kind, in the order the notices give', () => {
    expect(placed().findAll('h3').map(heading => heading.text())).toStrictEqual([...credited.kinds])
  })

  test('lists every source by its short name beside its year under its kind', () => {
    expect(placed().findAll('li button').map(source => source.text())).toStrictEqual(ordered.map(source => `${source.short}${source.year}`))
  })

  test.each(credited.kinds.map((kind, at) => [kind, at] as const))('draws the poster of %s beside its sources', (kind, at) => {
    expect(posterAt(placed(), at).get('svg').element.innerHTML).toBe(asShown(POSTERS[kind]!(), document.createElementNS('http://www.w3.org/2000/svg', 'svg')))
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(placed())).toStrictEqual([])
  })
})

describe('the note', () => {
  test('sets out the first source at rest', () => {
    expect(placed().get('[aria-live] .tm-stack-now').text()).toContain(`${ordered[0]!.short} ${ordered[0]!.year}`)
  })

  test.each(ordered.map(source => [source.key, source] as const))('sets out the citation and acknowledgment of %s once pressed', async (_, source) => {
    const widget = placed()
    const button = widget.findAll('li button')[ordered.indexOf(source)]!
    await button.trigger('click')
    const shown = widget.get('[aria-live] .tm-stack-now')
    expect([button.attributes('aria-pressed'), shown.findAll('p').map(part => part.element.innerHTML).slice(1)])
      .toStrictEqual(['true', [`${source.short} ${source.year}`, asShown(source.citation), asShown(source.acknowledgment)]])
  })
})

describe('holding a kind with a mouse', () => {
  test('plays a poster once a mouse rests on its sources, and lets the run end at rest once it leaves', async () => {
    const { run, settle } = running()
    const widget = placed()
    await widget.findAll('ul')[1]!.trigger('pointerenter', { pointerType: 'mouse' })
    expect(posterAt(widget, 1).attributes('data-playing')).toBeUndefined()
    await after(PAUSES.hold)
    expect(posterAt(widget, 1).attributes('data-playing')).toBe('')
    await widget.findAll('ul')[1]!.trigger('pointerleave')
    expect([posterAt(widget, 1).attributes('data-playing'), timed(run)]).toStrictEqual(['', [Infinity, 2]])
    settle()
    await flushPromises()
    expect(posterAt(widget, 1).attributes('data-playing')).toBeUndefined()
  })

  test('plays nothing for a mouse that crosses a poster quicker than the pause', async () => {
    running()
    const widget = placed()
    await posterAt(widget, 2).trigger('pointerenter', { pointerType: 'mouse' })
    await posterAt(widget, 2).trigger('pointerleave')
    await after(PAUSES.hold)
    expect(widget.findAll('[data-playing]')).toStrictEqual([])
  })

  test('holds a poster a mouse rests on through the mouse’s press and release', async () => {
    const { run } = running()
    const widget = placed()
    await posterAt(widget, 2).trigger('pointerenter', { pointerType: 'mouse' })
    await after(PAUSES.hold)
    await posterAt(widget, 2).trigger('pointerup', { pointerType: 'mouse' })
    expect(timed(run)).toStrictEqual([Infinity])
  })
})

describe('holding a kind by touch or by the keyboard', () => {
  test('plays a poster for as long as a finger presses on it', async () => {
    const { settle } = running()
    const widget = placed()
    await posterAt(widget, 0).trigger('pointerdown', { pointerType: 'touch' })
    expect(posterAt(widget, 0).attributes('data-playing')).toBe('')
    await posterAt(widget, 0).trigger('pointerup', { pointerType: 'touch' })
    settle()
    await flushPromises()
    expect(widget.findAll('[data-playing]')).toStrictEqual([])
  })

  test('moves the hold to the kind a finger presses next, the first finishing its run', async () => {
    running()
    const widget = placed()
    await posterAt(widget, 0).trigger('pointerdown', { pointerType: 'touch' })
    await posterAt(widget, 3).trigger('pointerdown', { pointerType: 'touch' })
    expect(widget.findAll('[data-playing]').map(poster => poster.attributes('style'))).toStrictEqual([0, 3].map(at => posterAt(widget, at).attributes('style')))
  })

  test('plays a poster while the keyboard’s focus rests on one of its sources', async () => {
    running()
    const widget = placed()
    await focusing('li button')
    await widget.get('li button').trigger('focusin')
    expect(posterAt(widget, 0).attributes('data-playing')).toBe('')
  })

  test('plays nothing where the focus reaches a source without the keyboard', async () => {
    running()
    vi.spyOn(Element.prototype, 'matches').mockReturnValue(false)
    const widget = placed()
    await widget.get('li button').trigger('focusin')
    expect(widget.findAll('[data-playing]')).toStrictEqual([])
  })
})

describe('letting a kind go', () => {
  test.each([
    { gone: 'focusout', held: 'focusin', on: 'li button' },
    { gone: 'pointercancel', held: 'pointerdown', on: '[aria-hidden="true"][style*="grid-area"]' }
  ])('lets the poster end its run at rest once a $gone ends the hold', async ({ gone, held, on }) => {
    const { settle } = running()
    const widget = placed()
    await focusing('li button')
    await widget.get(on).trigger(held, { pointerType: 'touch' })
    await widget.get(on).trigger(gone)
    settle()
    await flushPromises()
    expect(widget.findAll('[data-playing]')).toStrictEqual([])
  })
})

describe('the closing', () => {
  test('closes on the offer and the link to the license notices', () => {
    const closing = placed().get('figcaption')
    expect([closing.get('p').text(), closing.get('a').attributes('href')]).toStrictEqual(['The offer.', '/CREDITS.md'])
  })

  test('folds every source’s notice beneath the widget', () => {
    expect(placed().get('details').text()).toContain('Every notice.')
  })
})
