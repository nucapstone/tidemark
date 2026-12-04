import fs                from 'node:fs'
import path              from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import config       from '../../../docs/.vitepress/config/vitest.config.ts'
import { repoRoot } from '../../../docs/.vitepress/lib/shared/site/paths.ts'

const ROOT     = repoRoot(import.meta.url)
const SITE     = path.join(ROOT, 'docs', '.vitepress')
const TESTS    = path.join(ROOT, 'tests', 'site')
const TRIGGERS = config.test?.forceRerunTriggers ?? []
/**
 * The extensions of the modules a test file is named for.
 */
const MODULES = ['.css', '.json', '.ts', '.tsx']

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
    'tests/site/classroom/presentations/stage/random.test.ts.snap'
  ])('run every site test once %s changes', file => {
    expect(triggers(file)).toBe(true)
  })

  it('leave a module in the graph to the tests importing it', () => {
    expect(triggers('docs/.vitepress/lib/shared/tables/drawings.ts')).toBe(false)
  })
})

/**
 * Whether the test file at `file`, by its path under `tests/site/`, sits where a
 * module of its name sits under the site, its library, `docs/`, or the
 * repository's root, or under `tests/site/` itself for a test of a helper the
 * suites share in `common/`.
 */
const mirrors = (file: string): boolean => {
  const stem  = file.slice(0, -'.test.ts'.length)
  const roots = file.split(path.sep)[0] === 'common' ? [TESTS] : [SITE, path.join(SITE, 'lib'), path.dirname(SITE), ROOT]
  return roots.some(root => MODULES.some(extension => fs.existsSync(path.join(root, stem + extension))))
}

/**
 * Every test file Vitest collects, by its path under `tests/site/`, read from the
 * whole tree, since Vitest collects a dotted file Node's own glob leaves out.
 */
const COLLECTED = fs.readdirSync(TESTS, { encoding: 'utf8', recursive: true }).filter(file => file.endsWith('.test.ts'))

describe('the place of each test file', () => {
  it('mirrors the module the file tests', () => {
    expect(COLLECTED.filter(file => !mirrors(file))).toStrictEqual([])
  })
})

describe('the reporters', () => {
  it('include the one logging the error a worker thread ends on', () => {
    const workers = fileURLToPath(new URL('../../../docs/.vitepress/lib/config/workers.ts', import.meta.url))

    expect(config.test?.reporters).toContain(workers)
  })
})
