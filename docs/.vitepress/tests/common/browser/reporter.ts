import type { FullConfig, Reporter, Suite, TestCase, TestError, TestResult } from '@playwright/test/reporter'

import { ANNOTATION, failureLine } from './violation.ts'

/**
 * Prints each violation and each failure no violation explains, and closes on
 * the run's tally.
 */
export default class ViolationReporter implements Reporter {
  #checks     = 0
  #violations = 0

  /**
   * Counts the checks the run holds.
   */
  onBegin(_config: FullConfig, suite: Suite): void {
    this.#checks = suite.allTests().length
  }

  /**
   * Prints the run's tally.
   */
  onEnd(): void {
    console.log(`${this.#checks} checks, ${this.#violations} violations`)
  }

  /**
   * Prints an error raised outside any test.
   */
  onError(error: TestError): void {
    console.log(error.message)
  }

  /**
   * Prints each violation `result` holds, or its failure where it holds none.
   */
  onTestEnd(test: TestCase, result: TestResult): void {
    const lines = result.annotations.filter(({ type }) => type === ANNOTATION)
      .map(found => found.description)
    this.#violations += lines.length
    for (const line of lines) console.log(line)
    if (lines.length === 0 && result.status !== 'passed') {
      const [, scheme = ''] = test.titlePath()
      console.log(failureLine(test.title, scheme, result.status, result.error?.message))
    }
  }
}
