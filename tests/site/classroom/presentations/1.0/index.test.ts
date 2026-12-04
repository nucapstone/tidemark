// @vitest-environment happy-dom
import { describe, expect, test, vi } from 'vitest'

import { TALK } from '../../../../../docs/classroom/presentations/1.0/talk/talk.ts'
import { Deck } from '../../../../../docs/classroom/presentations/deck/deck.ts'

vi.mock('../../../../../docs/classroom/presentations/deck/deck.ts', () => ({ Deck: vi.fn<typeof Deck>() }))

describe('the 1.0 talk’s page', () => {
  test('declares what every slide draws from and plays the talk on the page’s stage', async () => {
    const main        = document.createElement('main')
    main.dataset.deck = ''
    document.body.append(main)
    const { DECK } = await import('../../../../../docs/classroom/presentations/1.0/index.ts')
    expect([document.querySelector('#tk-title') !== null, vi.mocked(Deck).mock.calls, DECK]).toStrictEqual([
      true, [[main, TALK]], vi.mocked(Deck).mock.instances[0]
    ])
  })
})
