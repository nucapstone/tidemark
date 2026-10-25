import { describe, expect, it } from 'vitest'

import { coded } from '../../../lib/shared/common/coded.ts'

describe('a line whose backticks mark code', () => {
  it('splits into its prose and its code, the code without its backticks', () => {
    expect(coded('Run with `--refresh`?')).toStrictEqual([
      { code: false, text: 'Run with ' },
      { code: true, text: '--refresh' },
      { code: false, text: '?' }
    ])
  })

  it('leaves out a run that holds nothing, as at a line opening on code', () => {
    expect(coded('`mise verify` passes')).toStrictEqual([
      { code: true, text: 'mise verify' },
      { code: false, text: ' passes' }
    ])
  })

  it('reads a line with no backticks as prose alone', () => {
    expect(coded('Look at the files')).toStrictEqual([{ code: false, text: 'Look at the files' }])
  })
})
