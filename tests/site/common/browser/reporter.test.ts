import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TestCase } from 'vitest/node'

import ViolationReporter from './reporter.ts'

const ended = (state: string, violations?: string[]) =>
  ({
    meta: () => ({ violations }),
    name: 'index.html',
    project: { name: 'dark' },
    result: () => ({ errors: [{ message: 'too long' }], state })
  }) as unknown as TestCase

describe('ViolationReporter', () => {
  beforeEach(() => {
    vi.stubEnv('GITHUB_ACTIONS', '')
  })

  it.each([
    ['nothing for a page that passes', ended('passed'), []],
    ['each violation', ended('failed', ['one', 'two']), ['one', 'two']],
    ['a failure no violation explains', ended('failed'), ['index.html failed in the dark scheme: too long']]
  ])('prints %s', (_shape, result, lines) => {
    const printed = vi.spyOn(console, 'log').mockReturnValue()
    new ViolationReporter().onTestCaseResult(result)
    expect(printed.mock.calls.flat()).toEqual(lines)
  })

  it('closes on the pages it read and the violations it printed', () => {
    const printed = vi.spyOn(console, 'log').mockReturnValue()
    const reporter = new ViolationReporter()
    reporter.onTestCaseResult(ended('passed'))
    reporter.onTestCaseResult(ended('failed', ['one', 'two']))
    reporter.onTestRunEnd()
    expect(printed).toHaveBeenLastCalledWith('2 checks, 2 violations')
  })
})
