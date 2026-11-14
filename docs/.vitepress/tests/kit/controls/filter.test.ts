// @vitest-environment happy-dom
import { Filter }                           from '@tidemark/kit/controls'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect }                 from 'vitest'
import { h, nextTick, ref }                 from 'vue'

import { FRAME, after, asking, facing, test } from '../../common/harness/mounting.ts'

/**
 * The page's body, which holds the filter's head and the card it sets on the
 * page.
 */
type Page = DOMWrapper<HTMLElement>

/**
 * Two marks a figure keys, each a dot in an ink of its own.
 */
const MARKS = [
  { ink: 'var(--tm-toronto)', mark: h('i', { class: 'tm-dot' }), name: 'Swath' },
  { ink: 'var(--tm-cashmere)', mark: h('i', { class: 'tm-dot' }), name: 'Gap' }
]

/**
 * A filter on the page picking one of two places, `narrow` where it opens as
 * a sheet, beside the place it has picked so far.
 */
async function filtered(narrow = false): Promise<{ page: Page, picked: () => string }> {
  void facing()
  const picked = ref('Bath')
  mount({
    render: () => h(Filter, { detail: 'Pass 7', label: 'Filter: change the gauge', marks: MARKS, narrow, title: picked.value, width: 320 }, {
      default : () => ['Bath', 'Wells'].map(place => h('button', { 'data-place': place, 'onClick': () => { picked.value = place }, 'type': 'button' }, place)),
      foot    : () => h('span', { class: 'tm-foot' }, 'Reset'),
      glyph   : () => h('i', { class: 'tm-glyph' })
    })
  }, { attachTo: document.body })
  await nextTick()
  return { page: new DOMWrapper(document.body), picked: () => picked.value }
}

/**
 * Reads whether the card stands open.
 */
const openIn = (page: Page): boolean => page.get('[data-filter=card]').attributes('data-state') === 'open'

/**
 * Presses the trigger and waits the frame the card takes the focus on.
 */
async function opening(page: Page): Promise<void> {
  await page.get('[data-filter=key]').trigger('click')
  await flushPromises()
  await after(2 * FRAME)
}

describe('a filter in a figure’s head', () => {
  test.override({ frame: 'clocked' })

  test('names what the figure shows over its detail beside its glyph, read out with its label', async () => {
    const { page } = await filtered()
    const key      = page.get('[data-filter=key]')
    expect([key.find('.tm-glyph').exists(), key.text(), key.attributes('aria-label')])
      .toStrictEqual([true, 'Bath Pass 7 Filter', 'Bath, Pass 7, Filter: change the gauge'])
  })

  test('opens its card from the trigger, draws the body and the foot, and takes the focus into it', async () => {
    const { page } = await filtered()
    expect([openIn(page), page.find('[data-place]').exists()]).toStrictEqual([false, false])
    await opening(page)
    const card = page.get('[role=dialog]')
    expect([openIn(page), card.findAll('[data-place]').length, card.find('.tm-foot').exists()])
      .toStrictEqual([true, 2, true])
    expect(card.element.contains(document.activeElement)).toBe(true)
  })

  test('renames its trigger after a pick inside the card', async () => {
    const { page, picked } = await filtered()
    await opening(page)
    await page.get('[data-place=Wells]').trigger('click')
    expect([picked(), page.get('[data-filter=key]').text()]).toStrictEqual(['Wells', 'Wells Pass 7 Filter'])
  })

})

describe('a filter shutting', () => {
  test.override({ frame: 'clocked' })

  test('shuts on Escape and hands the focus back to its trigger', async () => {
    const { page } = await filtered()
    await opening(page)
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    await flushPromises()
    await after(2 * FRAME)
    expect([openIn(page), document.activeElement]).toStrictEqual([false, page.get('[data-filter=key]').element])
  })

  test.for(['[aria-label="Close the filters"]', '[data-filter=backdrop]'])('shuts from %s', async shut => {
    const { page } = await filtered()
    await opening(page)
    await page.get(shut).trigger('click')
    await after(2 * FRAME)
    expect(openIn(page)).toBe(false)
  })

  test('stops drawing its body once it shuts where no motion runs', async () => {
    await asking('reduce')
    const { page } = await filtered()
    await opening(page)
    await page.get('[aria-label="Close the filters"]').trigger('click')
    await flushPromises()
    expect([page.get<HTMLElement>('[data-filter=card]').element.style.visibility, page.find('[data-place]').exists()])
      .toStrictEqual(['hidden', false])
  })

  test('keeps drawing its body while its card glides shut, and stops once the card’s own transition ends', async () => {
    const { page } = await filtered()
    await opening(page)
    const card = page.get<HTMLElement>('[data-filter=card]').element
    card.getAnimations = () => [new Animation()]
    const ending = async (target: Element): Promise<boolean> => {
      target.dispatchEvent(new Event('transitionend', { bubbles: true }))
      await nextTick()
      return page.find('[data-place]').exists()
    }
    const opened = await ending(card)
    await page.get('[aria-label="Close the filters"]').trigger('click')
    await flushPromises()
    expect([opened, await ending(page.get('[data-place]').element), await ending(card)]).toStrictEqual([true, true, false])
  })

})

describe('a filter’s card', () => {
  test.for([
    { narrow: false, shut: 'scale(0.12)', width: '354px' },
    { narrow: true, shut: 'translateY(105%)', width: '' }
  ])('grows from the corner or slides up as a sheet, where narrow is $narrow', async ({ narrow, shut, width }) => {
    const { page } = await filtered(narrow)
    const card     = page.get<HTMLElement>('[data-filter=card]').element
    expect([card.style.transform, card.style.width]).toStrictEqual([shut, width])
  })
})

describe('the key beside a filter', () => {
  test('hangs the figure’s marks from the head, each name a stop for the keyboard', async () => {
    const { page } = await filtered()
    const rows     = page.findAll('[data-filter=head] .tm-mark-key-row')
    expect(rows.map(row => [row.text(), row.attributes('tabindex')])).toStrictEqual([['Swath', '0'], ['Gap', '0']])
  })

  test('fills the filter’s word with the link’s water while a pointer rests on the trigger', async () => {
    const { page } = await filtered()
    const key      = page.get('[data-filter=key]')
    const water    = (): string => key.get<HTMLElement>('[aria-hidden=true]:last-child').element.style.getPropertyValue('--tm-water')
    await key.trigger('pointerenter')
    const lit = water()
    await key.trigger('pointerleave')
    expect([lit, water()]).toStrictEqual(['1', '0'])
  })

  test.for([
    { corner: true, drawn: true },
    { corner: false, drawn: false }
  ])('draws what the over slot holds only in the window’s corner, where corner is $corner', async ({ corner, drawn }) => {
    void facing()
    mount(() => h(Filter, { corner, detail: 'Pass 7', label: 'Filter', title: 'Bath', width: 320 }, {
      over: () => h('i', { class: 'tm-over' })
    }), { attachTo: document.body })
    await nextTick()
    expect(document.body.querySelector('.tm-over') !== null).toBe(drawn)
  })

  test('fills the filter’s word at once while lit, and after the link’s pause under a pointer', async () => {
    void facing()
    const lit  = ref(true)
    const key  = mount(() => h(Filter, { detail: 'Pass 7', label: 'Filter', lit: lit.value, title: 'Bath', width: 320 }))
      .get('[data-filter=key]')
    const word = (): CSSStyleDeclaration => key.get<HTMLElement>('[aria-hidden=true]:last-child').element.style
    const [water, pause] = [word().getPropertyValue('--tm-water'), word().transitionDelay]
    lit.value = false
    await key.trigger('pointerenter')
    expect([water, pause, word().transitionDelay]).toStrictEqual(['1', '0ms', 'var(--tm-pause-link)'])
  })
})
