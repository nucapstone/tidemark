import { expect } from 'vitest'

import { fileOf } from '../../../../docs/.vitepress/lib/shared/site/routes.ts'
import { PAGES }  from '../site/pages.ts'

const SPLICED = /—|[a-z]; [a-z]/u

declare module 'vitest' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    /**
     * Holds a string to one sentence of published prose, closing on a period
     * and joining its clauses with a word rather than a dash or a semicolon.
     */
    toBeHouseSentence: () => R
    /**
     * Holds a route to a page the site builds, reading the route to its file
     * through `fileOf`.
     */
    toLeadToAPage: () => R
  }
}

expect.extend({
  toBeHouseSentence(received: string) {
    return {
      message : () => `expected ${received} ${this.isNot ? 'not ' : ''}to be one sentence of house prose`,
      pass    : received.trim().endsWith('.') && !SPLICED.test(received)
    }
  },

  toLeadToAPage(received: string) {
    return {
      message : () => `expected ${received} ${this.isNot ? 'not ' : ''}to lead to a page the site builds`,
      pass    : PAGES.includes(fileOf(received))
    }
  }
})
