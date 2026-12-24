// @vitest-environment happy-dom
import { afterAll, describe, expect, test, vi } from 'vitest'

import { TALK } from '../../../../../docs/classroom/presentations/2.0/talk/talk.ts'
import { Deck } from '../../../../../docs/classroom/presentations/deck/deck.ts'

vi.mock('../../../../../docs/classroom/presentations/deck/deck.ts', () => ({ Deck: vi.fn<typeof Deck>() }))

const sheets = vi.hoisted(() => [] as string[])

vi.mock('../../../../../docs/classroom/presentations/styles/2.0/stage/stage.css', () => {
  sheets.push('stage')
  return {}
})
vi.mock('../../../../../docs/node_modules/katex/dist/katex.min.css', () => {
  sheets.push('katex')
  return {}
})
vi.mock('virtual:tidemark-faces.css', () => {
  sheets.push('faces')
  return {}
})

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('../../../../../docs/classroom/presentations/deck/deck.ts')
  vi.doUnmock('../../../../../docs/classroom/presentations/styles/2.0/stage/stage.css')
  vi.doUnmock('../../../../../docs/node_modules/katex/dist/katex.min.css')
  vi.doUnmock('virtual:tidemark-faces.css')
})

describe('the 2.0 talk’s page', () => {
  test('loads the stage’s sheet first, declares what every slide draws from, and plays the talk on the stage', async () => {
    const main = document.createElement('main')
    main.dataset.deck = ''
    document.body.append(main)
    const { DECK } = await import('../../../../../docs/classroom/presentations/2.0/index.ts')
    expect([sheets, document.querySelector('#tk-title') !== null, vi.mocked(Deck).mock.calls, DECK]).toStrictEqual([
      ['stage', 'katex', 'faces'],
      true,
      [[main, TALK]],
      vi.mocked(Deck).mock.instances[0]
    ])
  })
})
