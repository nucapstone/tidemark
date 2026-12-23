import { describe, expect, it } from 'vitest'

import {
  type Replayed,
  dataFound,
  findingsOf,
  pageFound
} from '../../../../docs/.vitepress/lib/shared/sandbox/replay.ts'
import { built, listed } from '../../common/sandbox/built.ts'

const visual = (key: string) => listed.find(each => each.key === key)!

/**
 * A replay whose update of the samples table passed, whose schedule rebuilt
 * differently and whose example matched, and whose rebuild differs from the
 * release's site in the schedule page alone.
 */
const REPLAYED: Replayed = {
  checks: {
    compare: { command: 'mise run data:compare -- --check', lines: [], passed: true },
    measure: { command: 'mise run data:measure -- --check', lines: [], passed: true },
    render: { command: 'mise run docs:render -- --check', lines: [], passed: true },
    samples: { command: 'mise x -- tidemark run samples', lines: [], passed: true },
    schedule: {
      command: 'mise run data:schedule -- --check',
      lines: ['looks holds 3309 rows', 'cycles holds 57 rows'],
      passed: false
    },
    snapshots: { command: 'mise run site:test', lines: [], passed: true }
  },
  commit: built.commit,
  compared: {
    differ: [
      { file: 'methods/schedule.html', held: 'both', visuals: ['ring', 'calendar'] },
      { file: 'assets/pass.bbbb2222.js', held: 'rebuilt', visuals: ['pass'] },
      { file: 'assets/pass.aaaa1111.js', held: 'released', visuals: ['pass'] }
    ],
    same: 9
  },
  release: '1.1.0',
  tag: '1.1.0'
}

/**
 * A replay whose update of the samples table failed, so no check of it ran.
 */
const STOPPED: Replayed = {
  ...REPLAYED,
  checks: { samples: { command: 'mise x -- tidemark run samples', lines: ['stopped'], passed: false } }
}

/**
 * A partial `--only site` replay that ran only site checks and skipped all data
 * checks and the samples update.
 */
const SITE_ONLY: Replayed = {
  ...REPLAYED,
  checks: {
    render: { command: 'mise run docs:render -- --check', lines: [], passed: true },
    snapshots: { command: 'mise run site:test', lines: [], passed: true }
  }
}

/**
 * A replay of the working tree, which no release carrying a site was compared
 * with.
 */
const WORKING: Replayed = { ...REPLAYED, compared: null, release: null, tag: null }

describe('what a replay found for a visual’s data', () => {
  it.each([
    { verdict: 'erratum', word: 'With correction' },
    { verdict: 'numerical', word: 'Within limits' }
  ] as const)('distinguishes $verdict from an exact match', ({ verdict, word }) => {
    const replayed = { ...REPLAYED, verification: { checks: { compare: { verdict } } } }
    expect(dataFound(visual('pass'), replayed)).toMatchObject({ mark: 'matched', word })
  })

  it.each([
    { key: 'pass', mark: 'matched', replayed: REPLAYED, word: 'Matches' },
    { key: 'ring', mark: 'differs', replayed: REPLAYED, word: 'Differs' },
    { key: 'catalog', mark: 'catalog', replayed: REPLAYED, word: 'As shipped' },
    { key: 'ring', mark: 'none', replayed: STOPPED, word: 'Not checked' },
    { key: 'ring', mark: 'none', replayed: SITE_ONLY, word: 'Not checked' },
    { key: 'ring', mark: 'none', replayed: null, word: 'Not replayed' }
  ])('reads $word for $key', ({ key, mark, replayed, word }) => {
    expect(dataFound(visual(key), replayed)).toMatchObject({ mark, word })
  })

  it('returns a plain not-checked finding for a partial --only site replay', () => {
    expect(dataFound(visual('ring'), SITE_ONLY)).toStrictEqual({
      mark: 'none',
      says: 'This replay checked no table behind `passes.json`.',
      word: 'Not checked'
    })
  })

  it('names each table a rebuild reads differently, joined as a sentence joins a list', () => {
    expect(dataFound(visual('ring'), REPLAYED).says).toContain('since looks holds 3309 rows and cycles holds 57 rows.')
  })

  it('names the update of the samples table that failed before any check started', () => {
    expect(dataFound(visual('ring'), STOPPED).says).toBe(
      'This replay checked no table behind `passes.json`, since `mise x -- tidemark run samples` ' +
        'failed before any check started.'
    )
  })
})

describe('what a replay found for the files a visual feeds', () => {
  it.each([
    { found: 'differs', key: 'ring', replayed: REPLAYED },
    { found: 'differs', key: 'pass', replayed: REPLAYED },
    { found: 'matched', key: 'catalog', replayed: REPLAYED },
    { found: 'none', key: 'pass', replayed: null },
    { found: 'none', key: 'pass', replayed: WORKING }
  ])('reads $found for $key', ({ found, key, replayed }) => {
    expect(pageFound(visual(key), replayed).mark).toBe(found)
  })

  it('says the replay has no release’s site where it compared the rebuild with none', () => {
    expect(pageFound(visual('ring'), WORKING)).toMatchObject({
      says: 'This replay has no release’s site to compare this build with, so no file of it has been compared.',
      word: 'Not compared'
    })
  })

  it('names a chunk a changed datum renamed as held by one site alone', () => {
    expect(pageFound(visual('pass'), REPLAYED).says).toBe(
      '`assets/pass.bbbb2222.js` is not in release 1.1.0’s site and `assets/pass.aaaa1111.js` is in release 1.1.0’s site alone.'
    )
  })

  it('names each differing file and the release it was compared with', () => {
    expect(pageFound(visual('ring'), REPLAYED).says).toBe('`methods/schedule.html` differs from release 1.1.0’s site.')
  })
})

describe('the rows the glass names what a replay found in', () => {
  it.each([
    { key: 'ring', replayed: REPLAYED, rows: ['Rebuild', 'Files'] },
    { key: 'ring', replayed: STOPPED, rows: ['Rebuild', 'Files'] },
    { key: 'catalog', replayed: null, rows: ['Rebuild', 'Files'] },
    { key: 'ring', replayed: null, rows: ['Replay'] }
  ])('names $rows for $key', ({ key, replayed, rows }) => {
    expect(findingsOf(visual(key), replayed).map(([word]) => word)).toStrictEqual(rows)
  })

  it('names the file a visual reads and what comparing its files waits on in the one row where no replay ran', () => {
    expect(findingsOf(visual('ring'), null)[0]![1].says).toContain(
      'nothing has rebuilt `passes.json` or compared the files it feeds'
    )
  })
})
