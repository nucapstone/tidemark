// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'
import { type VNode, h, ref }   from 'vue'

import { Card }                     from '../../theme/card.ts'
import { after, drawnAtOnce, test } from '../common/mounting.ts'

const SHUT = 100

const said = (what: string): VNode => h('span', {}, what)

const drawn = (): HTMLElement => {
  const panel = document.createElement('div')
  document.body.append(panel)
  return panel
}

describe('a card a reader opens', () => {
  test('closes a beat after the reader lets it go, and not before', async () => {
    const close = vi.fn<() => void>()
    new Card(SHUT, close).release()
    await after(SHUT - 1)
    expect(close).not.toHaveBeenCalled()
    await after(1)
    expect(close).toHaveBeenCalledOnce()
  })

  test('stays open for a reader who comes back before the beat is out', async () => {
    const close = vi.fn<() => void>()
    const card  = new Card(SHUT, close)
    card.release()
    await after(SHUT / 2)
    card.hold()
    await after(SHUT)
    expect(close).not.toHaveBeenCalled()
  })

  test('holds what it was opened on until it closes, and lets it go then', async () => {
    const card = new Card<string>(SHUT)
    card.open('the words', drawn)
    expect(card.held.value).toBe('the words')
    card.release()
    await after(SHUT)
    expect(card.held.value).toBeUndefined()
  })

  test('draws nothing while it holds nothing, and the teleported card once it does', () => {
    const card = new Card<string>(SHUT)
    expect(card.shown(said)).toBeNull()
    card.open('the words', drawn)
    expect(card.shown(said)?.props).toStrictEqual({ to: 'body' })
  })

})

describe('where a card sits', () => {
  test('seats itself beside its mark once the browser has drawn it', () => {
    drawnAtOnce()
    const card = new Card(SHUT)
    card.panel.value = drawn()
    card.seatBeside(drawn)
    expect(card.seat.value).not.toStrictEqual({ above: false, left: 0, top: 0 })
  })

  test('keeps its seat where no mark stands to measure beside', () => {
    drawnAtOnce()
    const card = new Card(SHUT)
    card.panel.value = drawn()
    const unbound = ref<HTMLElement>()
    card.seatBeside(() => unbound.value)
    expect(card.seated.style).toStrictEqual({ left: '0px', top: '0px' })
  })
})
