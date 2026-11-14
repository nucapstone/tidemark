import path              from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import config       from '../../config/vitest.config.ts'
import { repoRoot } from '../../lib/shared/site/paths.ts'

const ROOT     = repoRoot(import.meta.url)
const TRIGGERS = config.test?.forceRerunTriggers ?? []

/**
 * Whether a change to `file`, relative to the repository, makes `vitest --changed`
 * run every site test, by the patterns the configuration declares.
 */
const triggers = (file: string): boolean =>
  TRIGGERS.some(pattern => path.matchesGlob(path.join(ROOT, file), pattern))

describe('the rerun triggers', () => {
  it.each([
    'pyproject.toml',
    '.mise/tasks/py/affected',
    'src/tidemark/analysis/matchup/tables/residuals.parquet',
    'docs/.vitepress/tests/classroom/presentations/stage/random.test.ts.snap'
  ])('run every site test once %s changes', file => {
    expect(triggers(file)).toBe(true)
  })

  it('leave a module in the graph to the tests importing it', () => {
    expect(triggers('docs/.vitepress/lib/shared/tables/drawings.ts')).toBe(false)
  })
})

describe('the reporters', () => {
  it('include the one logging the error a worker thread ends on', () => {
    const workers = fileURLToPath(new URL('../../lib/config/workers.ts', import.meta.url))

    expect(config.test?.reporters).toContain(workers)
  })
})
