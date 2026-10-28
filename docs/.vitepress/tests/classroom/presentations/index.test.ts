// @vitest-environment happy-dom
import { describe, expect, test, vi } from 'vitest'

import { TALK }      from '../../../../classroom/presentations/1.0/talk/talk.ts'
import { Deck }      from '../../../../classroom/presentations/deck/deck.ts'
import { reloading } from '../../common/harness/mounting.ts'

vi.mock('../../../../classroom/presentations/deck/deck.ts', () => ({ Deck: vi.fn<typeof Deck>() }))

reloading()

describe('the 1.0 talk’s page', () => {
  test('declares what every slide draws from and plays the talk on the page’s stage', async () => {
    const main        = document.createElement('main')
    main.dataset.deck = ''
    document.body.append(main)
    const { DECK } = await import('../../../../classroom/presentations/1.0/index.ts')
    expect([document.querySelector('#tk-title') !== null, vi.mocked(Deck).mock.calls, DECK]).toStrictEqual([
      true, [[main, TALK]], vi.mocked(Deck).mock.instances[0]
    ])
  })
})
