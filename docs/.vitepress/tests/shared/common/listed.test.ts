import { describe, expect, it } from 'vitest'

import { listed } from '../../../lib/shared/common/listed.ts'

describe('a list as a sentence says it', () => {
  it.each([
    { said: 'Wells',                        type: 'conjunction', words: ['Wells'] },
    { said: 'Wells and Machias',            type: 'conjunction', words: ['Wells', 'Machias'] },
    { said: 'Wells, Machias, and Eastport', type: 'conjunction', words: ['Wells', 'Machias', 'Eastport'] },
    { said: 'Wells, Machias, or Eastport',  type: 'disjunction', words: ['Wells', 'Machias', 'Eastport'] },
    { said: '`--check` or `--dry`',         type: 'disjunction', words: ['`--check`', '`--dry`'] }
  ] as const)('joins $words as a $type into “$said”', ({ said, type, words }) => {
    expect(listed(words, type)).toBe(said)
  })

  it('joins by `and` where no way is named', () => {
    expect(listed(['Wells', 'Machias'])).toBe('Wells and Machias')
  })
})
