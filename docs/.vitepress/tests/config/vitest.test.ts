import fs   from 'node:fs'
import path from 'node:path'

import { parse }      from 'smol-toml'
import { expect, it } from 'vitest'

import { repoRoot } from '../../lib/shared/paths.ts'
import config       from '../../vitest.config.ts'

interface Gated {
  tool: { coverage: { report: { fail_under: number } } }
}

it('holds every metric of the site suite to the bar the package suite fails under', () => {
  const manifest = fs.readFileSync(path.join(repoRoot(import.meta.url), 'pyproject.toml'), 'utf8')
  const gate     = (parse(manifest) as unknown as Gated).tool.coverage.report.fail_under

  expect(config.test?.coverage?.thresholds)
    .toStrictEqual({ branches: gate, functions: gate, lines: gate, statements: gate })
})
