import fs from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import { FIGURES }                  from '../../lib/config/figures.ts'
import { PLACED }                   from '../../lib/config/placements.ts'
import { publishedOf, stampedOnce } from '../../lib/config/visuals.ts'
import { OPENINGS, SANDBOX }        from '../../lib/shared/site/content-schemas.ts'
import { projectFacts }             from '../../lib/shared/site/manifest.ts'
import { repoRoot }                 from '../../lib/shared/site/paths.ts'
import { sidebar }                  from '../common/front/front.ts'
import { built }                    from '../common/sandbox/built.ts'

/**
 * Every drawing a widget draws in its place, which stands as no visual of its own.
 */
const RESTING = new Set(Object.values(PLACED).flat().flatMap(placement => placement.rests ?? []))

/**
 * The tracked file at `file`, as the repository's root holds it.
 */
const read = (file: string): string => fs.readFileSync(`${repoRoot(import.meta.url)}/${file}`, 'utf8')

describe('every visual the site places', () => {
  it('lists each opening but the sandbox’s cabinet, and each drawing no widget draws in its place, once each', () => {
    const keys = built.visuals.map(visual => visual.key)
    expect([new Set(keys).size, keys.toSorted()]).toStrictEqual([keys.length, [
      ...OPENINGS.filter(name => name !== SANDBOX), ...Object.keys(FIGURES).filter(name => !RESTING.has(name))
    ].toSorted()])
  })

  it('opens on the drawing beneath the front page’s title and keeps the first page each visual stands on', () => {
    const plate = built.visuals.find(visual => visual.key === 'plate')!
    expect([built.visuals[0]!.key, plate.page, plate.of !== undefined]).toStrictEqual(['two-ways', 'data/stations.md', true])
  })

  it('names the heading each visual stands under by its words and its id', () => {
    expect(built.visuals.find(visual => visual.key === 'ring')).toMatchObject({
      anchor: 'the-coverage-map', kind: 'widget', page: 'methods/schedule.md', section: 'The Coverage Map', wraps: true
    })
  })

  it.each([
    { key: 'ring', valued: true, wraps: true },
    { key: 'rail', valued: false, wraps: true },
    { key: 'traced', valued: true, wraps: false },
    { key: 'spreads', valued: true, wraps: false },
    { key: 'kit', valued: false, wraps: true }
  ])('sets the stamp in the values line of $key, which wraps its section: $wraps, only where its line carries one', ({ key, valued, wraps }) => {
    expect(built.visuals.find(visual => visual.key === key)).toMatchObject({ valued, wraps })
  })

  it('names the commit the checkout holds, the repository the manifest names, and the release its version names', () => {
    const facts = projectFacts(import.meta.url)
    expect([/^[\da-f]{40}$/u.test(built.commit), built.repository, built.release, built.published])
      .toStrictEqual([true, facts.repository, facts.version, false])
  })
})

/**
 * A page drawing the visual `name` `drawn` times, beside `stamped` stamps.
 */
const paged = (name: string, drawn: number, stamped: number): string =>
  `${`<div data-visual="${name}"></div>`.repeat(drawn)}${`<span data-stamp="${name}"></span>`.repeat(stamped)}`

describe('the stamps each built page sets', () => {
  it.each([
    { drawn: 1, stamped: 1 },
    { drawn: 2, stamped: 2 },
    { drawn: 1, stamped: 0 }
  ])('passes a page drawing a visual $drawn times beside $stamped stamps', ({ drawn, stamped }) => {
    expect(() => { stampedOnce(paged('traced', drawn, stamped), 'offsets.md') }).not.toThrow()
  })

  it('fails a page stamping a visual twice beneath one drawing', () => {
    expect(() => { stampedOnce(paged('traced', 1, 2) + paged('ring', 1, 1), 'offsets.md') })
      .toThrow('offsets.md stamps traced more often than it draws it')
  })

  it('fails a page stamping a visual it never draws', () => {
    expect(() => { stampedOnce(paged('traced', 0, 1), 'offsets.md') })
      .toThrow('offsets.md stamps traced more often than it draws it')
  })
})

describe('whether a build records its version as published', () => {
  it.each([
    { held: undefined, published: false },
    { held: '',        published: false },
    { held: '1.1.0',   published: false },
    { held: '1.2.0',   published: true  }
  ])('reads 1.2.0 as published $published where PUBLISHED holds $held', ({ held, published }) => {
    vi.stubEnv('PUBLISHED', held)
    expect(publishedOf('1.2.0')).toBe(published)
  })
})

describe('the deploy a published release starts', () => {
  it('records the release as published once PUBLISHED names the version the commit records', async () => {
    vi.doMock('../../lib/config/lineage.ts', async original => ({
      ...await original<object>(),
      scanned: () => Promise.resolve({ carded: {}, graph: new Map(), reached: {} })
    }))
    vi.doMock('../../lib/config/rendering.ts', () => ({ rendering: () => Promise.resolve([]) }))
    vi.resetModules()
    vi.stubEnv('PUBLISHED', projectFacts(import.meta.url).version)
    const { provenance } = await import('../../lib/config/visuals.ts')
    expect((await provenance(import.meta.url, sidebar)).built.published).toBe(true)
    vi.doUnmock('../../lib/config/lineage.ts')
    vi.doUnmock('../../lib/config/rendering.ts')
  })

  it('runs from gha:roll through the input the build reads', () => {
    expect([read('.mise/tasks/gha/roll.py'), read('.github/workflows/pages.yml')]).toStrictEqual([
      expect.stringMatching(/"pages\.yml",\s+"--ref",\s+"main",\s+"--raw-field",\s+f"published=\{self\.released\.version\}"/u),
      expect.stringMatching(/workflow_dispatch:\s+inputs:\s+published :[\s\S]+Build the site\s+env {2}: \{ PUBLISHED: "\$\{\{ inputs\.published \}\}" \}/u)
    ])
  })
})
