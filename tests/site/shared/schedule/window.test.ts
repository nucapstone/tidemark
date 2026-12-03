import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { PROBES, RUN, SEARCH, WINDOW, counted } from '../../../../docs/.vitepress/lib/shared/schedule/window.ts'

const PAGE = readFileSync(new URL('../../../../docs/pages/data/swot.md', import.meta.url), 'utf8')

describe('the search along pass 285', () => {
  it('finds the run of lines the middle pixel counts', () => {
    expect(RUN).toStrictEqual({ from: 92, to: 396 })
  })

  it('reads a window one stride past the positions within reach', () => {
    expect(WINDOW).toStrictEqual({ from: 164, left: 66, right: 54, to: 328 })
  })

  it('counts a probe only inside the run', () => {
    expect([counted(PROBES[0]!), counted(RUN.from - SEARCH.spacing), counted(RUN.from), counted(RUN.to), counted(RUN.to + SEARCH.spacing)])
      .toStrictEqual([false, false, true, true, false])
  })

  it('reads the sizes the page gives', () => {
    expect(PAGE).toContain(`about ${SEARCH.read.found} MB a pass, against about ${SEARCH.read.whole} MB across the whole pass`)
  })
})
