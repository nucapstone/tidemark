import { describe, expect, it } from 'vitest'

import { joined, listed } from '../../../../docs/.vitepress/lib/shared/common/listed.ts'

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

describe('a list of items set in markup of their own', () => {
  it.each([
    { items: [['a']],               said: [['a']]                                },
    { items: [['a'], ['b']],        said: [['a'], ' and ', ['b']]                },
    { items: [['a'], ['b'], ['c']], said: [['a'], ', ', ['b'], ', and ', ['c']] }
  ])('keeps each of $items as given and writes the words between them', ({ items, said }) => {
    expect(joined(items)).toStrictEqual(said)
  })

  it('joins by `or` where it is a disjunction, keeping each item the same object', () => {
    const items = [{ key: 'a' }, { key: 'b' }]
    const said  = joined(items, 'disjunction')
    expect(said).toStrictEqual([items[0], ' or ', items[1]])
    expect(said[0]).toBe(items[0])
  })
})
