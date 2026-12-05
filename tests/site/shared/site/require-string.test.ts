import { describe, expect, it } from 'vitest'

import { requireString } from '../../../../docs/.vitepress/lib/shared/site/require-string.ts'

describe('requireString', () => {
  it('returns a string that holds text', () => {
    expect(requireString('Tidemark', 'no title')).toBe('Tidemark')
  })

  it.each([
    { label: 'a missing value', value: undefined },
    { label: 'a number',        value: 5069      },
    { label: 'an empty string', value: ''        },
    { label: 'blank space',     value: '   '     }
  ])('throws its message for $label', ({ value }) => {
    expect(() => requireString(value, 'no title')).toThrow('no title')
  })
})
