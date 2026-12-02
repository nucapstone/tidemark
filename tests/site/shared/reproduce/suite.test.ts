import path from 'node:path'

import { describe, expect } from 'vitest'

import { recorded }  from '../../../../docs/.vitepress/lib/shared/reproduce/suite.ts'
import { publicDir } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { test }      from '../../common/harness/checkout.ts'
import fixture       from '../../common/reproduce/suite.json' with { type: 'json' }

const RUN = {
  folders : [{ failed: 1, folder: 'tests/py/hooks', modules: [2], passed: 1, seconds: 0.5, skipped: 0 }],
  passed  : 1
}

describe('the suite’s results', () => {
  test('reads the run a build recorded wherever the public folder holds one', ({ checkout }) => {
    const { metaUrl } = checkout({ 'docs/public/suite.json': JSON.stringify(RUN) })
    expect(recorded([path.join(publicDir(metaUrl), 'suite.json')])).toStrictEqual(RUN)
  })

  test('reads the fixture the tests hold wherever a build has no recorded run', () => {
    expect(recorded([])).toStrictEqual(fixture)
  })
})
