// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'
import { ref }                  from 'vue'

import { Card }        from '../../theme/card.ts'
import { after, test } from '../common/mounting.ts'

const SHUT = 100

const drawn = (): HTMLElement => {
  const panel = document.createElement('div')
  document.body.append(panel)
  return panel
}

describe('a card a reader opens', () => {
  test('closes a beat after the reader lets it go, and not before', async () => {
    const close = vi.fn<() => void>()
    new Card(close, SHUT).release()
    await after(SHUT - 1)
    expect(close).not.toHaveBeenCalled()
    await after(1)
    expect(close).toHaveBeenCalledOnce()
  })

  test('stays open for a reader who comes back before the beat is out', async () => {
    const close = vi.fn<() => void>()
    const card  = new Card(close, SHUT)
    card.release()
    await after(SHUT / 2)
    card.hold()
    await after(SHUT)
    expect(close).not.toHaveBeenCalled()
  })

  test('seats itself beside its mark once the browser has drawn it', () => {
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run() })
    const card = new Card(() => {}, SHUT)
    card.panel.value = drawn()
    card.seatBeside(() => drawn())
    expect(card.seat.value).not.toStrictEqual({ above: false, left: 0, top: 0 })
  })

  test('keeps its seat where no mark stands to measure beside', () => {
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run() })
    const card = new Card(() => {}, SHUT)
    card.panel.value = drawn()
    const unbound = ref<HTMLElement>()
    card.seatBeside(() => unbound.value)
    expect(card.seat.value).toStrictEqual({ above: false, left: 0, top: 0 })
  })
})
