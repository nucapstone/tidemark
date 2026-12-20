import type { Reporter, TestCase } from 'vitest/node'

import { failureLine } from './violation.ts'

/** Keep source annotations alongside Vitest's diagnostics. */
export default class ViolationReporter implements Reporter {
  #checks = 0
  #violations = 0

  onTestCaseResult(test: TestCase): void {
    this.#checks++
    const lines = test.meta().violations ?? []
    this.#violations += lines.length
    for (const line of lines) console.log(line)
    const result = test.result()
    if (lines.length === 0 && result.state === 'failed' && test.name.endsWith('.html')) {
      console.log(failureLine(test.name, test.project.name, result.state, result.errors[0]?.message))
    }
  }

  onTestRunEnd(): void {
    console.log(`${this.#checks} checks, ${this.#violations} violations`)
  }
}
