// @vitest-environment happy-dom
import { Card }                 from '@tidemark/kit/chrome'
import { PAUSES }               from '@tidemark/kit/drawing'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { type VNode, defineComponent, h, mergeProps, nextTick } from 'vue'

import { type Seat, seated, seating } from '../../../../docs/kit/chrome/seating.ts'
import { after, browser, test }       from '../../common/harness/mounting.ts'

type Stands = Record<'mark' | 'panel', DOMRect>

const SHUT = PAUSES.glossary
const Host = defineComponent({
  setup: () => ({ card: new Card<string>(SHUT) }),

  render() {
    const tap = ({ currentTarget }: MouseEvent): void => {
      this.card.open('the words', currentTarget as HTMLElement)
    }
    return h('div', [
      h('span', { class: 'mark', onClick: tap }, 'the words'),
      this.card.shown(held => h('span', mergeProps({ class: 'panel' }, this.card.seated, this.card.kept), held))
    ])
  }
})

/**
 * A page holding one mark and the card it opens, where each element measures as
 * `stands` says its class does, so a test moves the mark or sizes the card the
 * way a layout would.
 */
function hosted(stands = standing()): { card: Card<string>, mark: HTMLElement } {
  const at = (element: Element): DOMRect => stands[element.classList.contains('panel') ? 'panel' : 'mark']
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function measured(this: Element) {
    return at(this)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function wide(this: HTMLElement) {
    return at(this).width
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function tall(this: HTMLElement) {
    return at(this).height
  })
  const { vm } = mount(Host, { attachTo: document.body })
  return { card: vm.card, mark: document.querySelector<HTMLElement>('.mark')! }
}

const said = (what: string): VNode => h('span', {}, what)

/**
 * Where the card should stand for the mark `stands` measures in a window of the
 * current size, the panel on the page measuring as `stands` says.
 */
const seatFor = async (stands: Stands): Promise<Seat> => seated(
  { getBoundingClientRect: () => stands.mark },
  document.querySelector<HTMLElement>('.panel')!,
  await seating({ height: innerHeight, width: innerWidth, x: 0, y: 0 })
)

const standing = (): Stands => ({ mark: new DOMRect(200, 100, 40, 20), panel: new DOMRect(0, 0, 300, 150) })

describe('a panel the pointer rests on', () => {
  test('stays open while the pointer rests on its panel, and shuts a beat after the pointer leaves it', async () => {
    const { card, mark } = hosted()
    card.open('the words', mark)
    await nextTick()
    const panel = document.querySelector<HTMLElement>('.panel')!
    card.release()
    panel.dispatchEvent(new PointerEvent('pointerenter'))
    await after(SHUT)
    expect(card.held.value).toBe('the words')
    panel.dispatchEvent(new PointerEvent('pointerleave'))
    await after(SHUT)
    expect(card.held.value).toBeUndefined()
  })
})

describe('a card a reader opens', () => {
  test('holds what it was opened on, beside the mark it was opened beside', () => {
    const { card, mark } = hosted()
    card.open('the words', mark)
    expect([card.held.value, card.mark.value]).toStrictEqual(['the words', mark])
  })

  test('closes a beat after the reader lets it go, and not before', async () => {
    const { card, mark } = hosted()
    card.open('the words', mark)
    card.release()
    await after(SHUT - 1)
    expect(card.held.value).toBe('the words')
    await after(1)
    expect([card.held.value, card.mark.value]).toStrictEqual([undefined, undefined])
  })

  test('closes on Escape and ignores other keys', async () => {
    const { card, mark } = hosted()
    card.open('the words', mark)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    await after(SHUT)
    expect(card.held.value).toBe('the words')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await after(SHUT)
    expect(card.held.value).toBeUndefined()
  })

  test('draws nothing while it holds nothing, and eases the teleported card in once it does', async () => {
    const { card, mark } = hosted()
    const [eased]        = card.shown(said).children as VNode[]
    expect([card.shown(said).props, eased!.props]).toStrictEqual([{ to: 'body' }, { name: 'tm-card' }])
    expect(document.querySelector('.panel')).toBeNull()
    card.open('the words', mark)
    await nextTick()
    expect(document.querySelector('.panel')).not.toBeNull()
  })


  test('names the panel it draws, so a mark can point a screen reader at it', async () => {
    const { card, mark } = hosted()
    card.open('the words', mark)
    await nextTick()
    const panel = document.querySelector('.panel')!
    expect([panel.id, panel.getAttribute('role')]).toStrictEqual([card.id, 'tooltip'])
  })
})

describe('the surface a card lies on', () => {
  test('lays the panel on the card surface, seated in the window, beside its own class', async () => {
    const { card, mark } = hosted()
    card.open('the words', mark)
    await nextTick()
    expect([...document.querySelector('.panel')!.classList])
      .toStrictEqual(['panel', 'tm-card', 'tm-card-seated'])
  })
})

/**
 * Each way a reader opens the card on its mark, reaching for it or tapping it.
 */
const OPENINGS = [
  {
    by      : 'a reach',
    opening : (card: Card<string>, mark: HTMLElement): void => { card.open('the words', mark) }
  },
  {
    by      : 'a tap',
    opening : (_: Card<string>, mark: HTMLElement): void => { mark.click() }
  }
]

/**
 * Each way a mark moves under an open card, beside where it stands once moved.
 */
const MOVES = [
  {
    moves  : 'as the page scrolls under it',
    moving : (): void => { window.dispatchEvent(new Event('scroll')) },
    to     : new DOMRect(200, 400, 40, 20)
  },
  {
    moves  : 'once the mark has finished growing',
    moving : (mark: HTMLElement): void => { mark.dispatchEvent(new Event('transitionend')) },
    to     : new DOMRect(196, 96, 48, 28)
  }
]

describe('a card opened before Floating UI has loaded', () => {
  test('stays hidden until it can be seated', async () => {
    const stands         = standing()
    const { card, mark } = hosted(stands)
    card.open('the words', mark)
    const opened = card.seated.style.visibility
    await vi.dynamicImportSettled()
    await flushPromises()
    const seat = await seatFor(stands)
    expect([opened, card.seated.style]).toStrictEqual(['hidden', { left: `${seat.left}px`, top: `${seat.top}px` }])
  })
})

describe('where a card sits', () => {
  test.for(OPENINGS)('seats itself beside its mark once $by opens it', async ({ opening }) => {
    const stands         = standing()
    const { card, mark } = hosted(stands)
    opening(card, mark)
    await flushPromises()
    const seat = await seatFor(stands)
    expect([card.seat.value, card.seated.style])
      .toStrictEqual([seat, { left: `${seat.left}px`, top: `${seat.top}px` }])
  })

  test.for(MOVES)('follows its mark $moves', async ({ moving, to }) => {
    const stands         = standing()
    const { card, mark } = hosted(stands)
    card.open('the words', mark)
    await flushPromises()
    stands.mark = to
    moving(mark)
    await flushPromises()
    expect(card.seat.value).toStrictEqual(await seatFor(stands))
  })

  test('holds itself inside a window that narrows while it is open', async () => {
    const stands         = standing()
    const { card, mark } = hosted(stands)
    card.open('the words', mark)
    await flushPromises()
    browser().setViewport({ width: 320 })
    await flushPromises()
    expect(card.seat.value).toStrictEqual(await seatFor(stands))
    expect(card.seat.value.left + stands.panel.width).toBeLessThan(320)
  })

  test.for([
    { above: '',        at: new DOMRect(40, 700, 60, 20), says: 'over its mark, rising toward it' },
    { above: undefined, at: new DOMRect(40, 100, 60, 20), says: 'under its mark, falling toward it' }
  ])('marks a card seated $says', async ({ above, at }) => {
    const { card, mark } = hosted({ mark: at, panel: new DOMRect(0, 0, 300, 150) })
    card.open('the words', mark)
    await flushPromises()
    expect(card.seated['data-above']).toBe(above)
  })
})
