// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { SEATING, type Seat, type Standing, seated, seating } from '../../../../docs/kit/chrome/seating.ts'

const ROOM  = { height: 800, width: 1200, x: 0, y: 0 }
const PHONE = { height: 780, width: 390, x: 0, y: 0 }

/**
 * A panel `width` by `height` fixed on the page as a card's is, measuring as a
 * layout would.
 */
function panel(width = 300, height = 120): HTMLElement {
  const made = document.createElement('div')
  Object.assign(made.style, { height: `${height}px`, position: 'fixed', width: `${width}px` })
  Object.defineProperties(made, { offsetHeight: { value: height }, offsetWidth: { value: width } })
  document.body.append(made)
  return made
}

/**
 * A word 80 wide and 20 tall standing at `left` and `top` in the window.
 */
const word = (left: number, top: number): Standing =>
  ({ getBoundingClientRect: () => new DOMRect(left, top, 80, 20) })

/**
 * Where a panel opening beside `at` stands in `room`.
 */
const seat = async (at: Standing, made = panel(), room = ROOM): Promise<Seat> =>
  seated(at, made, await seating(room))

describe('seating a panel', () => {
  it.each([
    { above: false, says: 'under the word with room below', top: 120 + SEATING.gap, word: word(500, 100) },
    { above: true,  says: 'over the word once it runs out', top: 580 - SEATING.gap, word: word(500, 700) }
  ])('opens $says', async ({ above, top, word: at }) => {
    const opened = await seat(at)
    expect([opened.above, opened.top]).toStrictEqual([above, top])
  })

  it('stays under the word where neither side has room, since the page scrolls down', async () => {
    expect((await seat(word(500, 60), panel(300, 700))).above).toBe(false)
  })

  it('centers the panel on the word it explains', async () => {
    expect((await seat(word(500, 100))).left).toBe(500 + 40 - 150)
  })
})

describe('a panel the window holds', () => {
  it.each([
    { left: SEATING.edge,       says: 'past the left edge',           wide: 300,  word: word(10, 100)   },
    { left: 900 - SEATING.edge, says: 'past the right edge',          wide: 300,  word: word(1150, 100) },
    { left: SEATING.edge,       says: 'wider than the window at all', wide: 1400, word: word(100, 100)  }
  ])('holds a panel that would open $says inside the window', async ({ left, wide, word: at }) => {
    expect((await seat(at, panel(wide))).left).toBe(left)
  })

  it.each([
    { says: 'a tall panel in a short window, its foot on the screen', tall: 460, top: 320 - SEATING.edge },
    { says: 'a panel taller than the whole window at its top edge',   tall: 900, top: SEATING.edge       }
  ])('seats $says', async ({ tall, top }) => {
    expect((await seat(word(150, 300), panel(300, tall), PHONE)).top).toBe(top)
  })
})

describe('a panel whose word leaves the window', () => {
  it.each([
    { says: 'the top',  top: -200 + 20 + SEATING.gap, word: word(500, -200) },
    { says: 'the foot', top: 900 - 120 - SEATING.gap, word: word(500, 900)  }
  ])('leaves with its word once the word scrolls past $says of the window', async ({ top, word: at }) => {
    expect((await seat(at)).top).toBe(top)
  })
})
