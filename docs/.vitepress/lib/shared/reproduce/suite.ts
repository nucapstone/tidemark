import fixture from '../../../../../tests/site/common/reproduce/suite.json' with { type: 'json' }

import fs from 'node:fs'

/**
 * How the tests of one module folder under `tests/py/` ended, how long they ran,
 * and how many tests each of its modules holds, in the order of their paths.
 */
interface Folder {
  failed  : number
  folder  : string
  modules : readonly number[]
  passed  : number
  seconds : number
  skipped : number
}

/**
 * The Python suite's results as `repo:tally` publishes them into
 * `suite.json`, each module folder in the order of its path, beside the tests
 * passed in all.
 */
export interface Suite {
  folders : readonly Folder[]
  passed  : number
}

/**
 * Reads the results in `file`, the run a `🌊 Pages` build recorded, or the
 * fixture the site's tests hold wherever a build has no recorded run.
 */
export const recorded = ([file]: readonly string[]): Suite =>
  file ? JSON.parse(fs.readFileSync(file, 'utf8')) as Suite : fixture
