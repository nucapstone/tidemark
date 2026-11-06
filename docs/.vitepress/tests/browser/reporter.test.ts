import type { Suite, TestCase, TestResult } from '@playwright/test/reporter'
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest'

import ViolationReporter from '../common/browser/reporter.ts'
import { ANNOTATION }    from '../common/browser/violation.ts'

const CASE = { title: 'index.html', titlePath: () => ['', 'dark', 'axe.spec.ts', 'index.html'] } as unknown as TestCase

/**
 * The result of a test that ended on `status` holding an annotation per line
 * of `lines`.
 */
const ended = (status: TestResult['status'], lines: string[] = [], message?: string): TestResult => ({
  annotations : lines.map(description => ({ description, type: ANNOTATION })),
  error       : { message },
  status
}) as unknown as TestResult

describe('ViolationReporter', () => {
  let printed: Mock<typeof console.log>
  let reporter: ViolationReporter

  beforeEach(() => {
    vi.stubEnv('GITHUB_ACTIONS', '')
    printed  = vi.spyOn(console, 'log').mockReturnValue()
    reporter = new ViolationReporter()
  })

  it.each([
    ['nothing for a page that passes', ended('passed'), []],
    ['each violation', ended('failed', ['one', 'two'], 'unused'), ['one', 'two']],
    [
      'a failure no violation explains', ended('timedOut', [], 'too long'),
      ['index.html timedOut in the dark scheme: too long']
    ]
  ])('prints %s', (_shape, result, lines) => {
    reporter.onTestEnd(CASE, result)
    expect(printed.mock.calls.flat()).toEqual(lines)
  })

  it('leaves another annotation type out', () => {
    reporter.onTestEnd(CASE, {
      annotations : [{ description: 'skipped', type: 'other' }],
      status      : 'passed'
    } as unknown as TestResult)
    expect(printed).not.toHaveBeenCalled()
  })

  it('prints an error from outside any test', () => {
    reporter.onError({ message: 'no server' })
    expect(printed).toHaveBeenCalledWith('no server')
  })

  it('closes on the pages it read and the violations it printed', () => {
    reporter.onBegin({} as never, { allTests: () => [CASE, CASE] } as unknown as Suite)
    reporter.onTestEnd(CASE, ended('failed', ['one', 'two']))
    reporter.onEnd()
    expect(printed).toHaveBeenLastCalledWith('2 checks, 2 violations')
  })
})
