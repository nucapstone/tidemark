import fs from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import { FIGURES } from '../../../docs/.vitepress/lib/config/figures.ts'
import { PLACED } from '../../../docs/.vitepress/lib/config/placements.ts'
import * as visuals from '../../../docs/.vitepress/lib/config/visuals.ts'
import { OPENINGS, SANDBOX } from '../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { projectFacts } from '../../../docs/.vitepress/lib/shared/site/manifest.ts'
import { repoRoot } from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { sidebar } from '../common/front/front.ts'
import { built } from '../common/sandbox/built.ts'

/**
 * Every drawing a widget draws in its place, which stands as no visual of its own.
 */
const RESTING = new Set(
  Object.values(PLACED)
    .flat()
    .flatMap(placement => placement.rests ?? [])
)

/**
 * The tracked file at `file`, as the repository's root holds it.
 */
const read = (file: string): string => fs.readFileSync(`${repoRoot(import.meta.url)}/${file}`, 'utf8')

describe('every visual the site places', () => {
  it('lists each opening but the sandbox’s cabinet, and each drawing no widget draws in its place, once each', () => {
    const keys = built.visuals.map(visual => visual.key)
    expect([new Set(keys).size, keys.toSorted()]).toStrictEqual([
      keys.length,
      [
        ...OPENINGS.filter(name => name !== SANDBOX),
        ...Object.keys(FIGURES).filter(name => !RESTING.has(name))
      ].toSorted()
    ])
  })

  it('opens on the drawing beneath the front page’s title and keeps the first page each visual stands on', () => {
    const plate = built.visuals.find(visual => visual.key === 'plate')!
    expect([built.visuals[0]!.key, plate.page, plate.of !== undefined]).toStrictEqual([
      'two-ways',
      'data/stations.md',
      true
    ])
  })

  it('names the heading each visual stands under by its words and its id', () => {
    expect(built.visuals.find(visual => visual.key === 'ring')).toMatchObject({
      anchor: 'the-coverage-map',
      kind: 'widget',
      page: 'methods/schedule.md',
      section: 'The Coverage Map',
      wraps: true
    })
  })
})

describe('the stamps on each visual', () => {
  it.each([
    { key: 'ring', valued: true, wraps: true },
    { key: 'rail', valued: false, wraps: true },
    { key: 'traced', valued: true, wraps: false },
    { key: 'spreads', valued: true, wraps: false },
    { key: 'kit', valued: false, wraps: true }
  ])(
    'sets the stamp in the values line of $key, which wraps its section: $wraps, only where its line carries one',
    ({ key, valued, wraps }) => {
      expect(built.visuals.find(visual => visual.key === key)).toMatchObject({ valued, wraps })
    }
  )

  it('names the commit the checkout holds, the repository the manifest names, and the release its version names', () => {
    const facts = projectFacts(import.meta.url)
    const releases = JSON.parse(read('docs/.vitepress/lib/rendered/releases.json')) as { tag: string }[]
    expect([/^[\da-f]{40}$/u.test(built.commit), built.repository, built.release, built.published]).toStrictEqual([
      true,
      facts.repository,
      facts.version,
      releases.some(({ tag }) => tag === facts.version)
    ])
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
    expect(() => {
      visuals.stampedOnce(paged('traced', drawn, stamped), 'offsets.md')
    }).not.toThrow()
  })

  it('fails a page stamping a visual twice beneath one drawing', () => {
    expect(() => {
      visuals.stampedOnce(paged('traced', 1, 2) + paged('ring', 1, 1), 'offsets.md')
    }).toThrow('offsets.md stamps traced more often than it draws it')
  })

  it('fails a page stamping a visual it never draws', () => {
    expect(() => {
      visuals.stampedOnce(paged('traced', 0, 1), 'offsets.md')
    }).toThrow('offsets.md stamps traced more often than it draws it')
  })
})

describe('numeric release order', () => {
  it.each([
    { expected: 0, left: '2.0.0', right: '2.0.0' },
    { expected: 1, left: '1.10.0', right: '1.9.0' },
    { expected: -1, left: '1.5.0', right: '2.0.0' }
  ])('orders $left against $right as $expected', ({ expected, left, right }) => {
    expect(Math.sign(visuals.compareVersions(left, right))).toBe(expected)
  })
})

describe('hermetic single-build pages workflow', () => {
  it('builds the site without PUBLISHED inputs or build-time GitHub tokens', () => {
    const workflow = read('.github/workflows/pages.yml')
    expect(workflow).not.toMatch(/inputs:\s+published/u)
    expect(workflow).not.toContain('PUBLISHED')
    expect(workflow).toMatch(/Build the site\s+run {2}: mise run site:build/u)
  })

  it.each([
    { published: false, version: '2.0.0' },
    { published: true, version: '1.3.0' }
  ])('checks the exact tag $version independently of replay eligibility', async ({ published, version }) => {
    vi.doMock('../../../docs/.vitepress/lib/config/lineage.ts', async original => ({
      ...(await original<object>()),
      scanned: () => Promise.resolve({ carded: {}, graph: new Map(), reached: {} })
    }))
    vi.doMock('../../../docs/.vitepress/lib/config/rendering.ts', () => ({ rendering: () => Promise.resolve([]) }))
    vi.doMock('../../../docs/.vitepress/lib/shared/site/manifest.ts', async original => ({
      ...(await original<object>()),
      projectFacts: (metaUrl: string) => ({ ...projectFacts(metaUrl), version }),
      readReleasesManifest: () => JSON.stringify([kept('1.3.0'), kept('2.0.1')])
    }))
    vi.resetModules()
    const { provenance } = await import('../../../docs/.vitepress/lib/config/visuals.ts')
    expect((await provenance(import.meta.url, sidebar)).built.published).toBe(published)
    vi.doUnmock('../../../docs/.vitepress/lib/config/lineage.ts')
    vi.doUnmock('../../../docs/.vitepress/lib/config/rendering.ts')
    vi.doUnmock('../../../docs/.vitepress/lib/shared/site/manifest.ts')
  })
})

/**
 * The instant GitHub published each release a case lists.
 */
const PUBLISHED_AT = '2026-11-14T21:38:44Z'

/**
 * Release `tag` as a replay reads it, at `bytes` bytes and published at
 * `PUBLISHED_AT`.
 */
const kept = (tag: string, bytes = 2e9) => ({ bytes, published: PUBLISHED_AT, tag })

describe('the releases a replay can rebuild', () => {
  it(
    'keeps each published release up to the recorded version that carries its site, ' +
      'newest first, including the current version and excluding later releases',
    () => {
      const { version } = projectFacts(import.meta.url)
      const manifest = JSON.stringify([
        kept('1.2.0'),
        kept(version),
        kept('99.0.0'),
        { bytes: 2e9, has_site: false, published: PUBLISHED_AT, tag: '1.1.0' },
        { bytes: 4.5e9, published: PUBLISHED_AT, tag: '1.2.1' },
        { bytes: 2e9, published: PUBLISHED_AT, tag: '1.4.0' }
      ])
      expect(visuals.replayable(import.meta.url, () => manifest)).toStrictEqual([
        kept(version),
        kept('1.4.0'),
        kept('1.2.1', 4.5e9),
        kept('1.2.0')
      ])
    }
  )

  it('supports object-wrapped releases.json payloads', () => {
    const manifest = JSON.stringify({ releases: [{ bytes: 2e9, published: PUBLISHED_AT, tag: '1.4.0' }] })
    expect(visuals.replayable(import.meta.url, () => manifest)).toStrictEqual([kept('1.4.0')])
  })

  it.each(['1.3.0'])('leaves out %s, not passed on both systems, which differ on some observations', tag => {
    const manifest = JSON.stringify([
      { bytes: 2e9, published: PUBLISHED_AT, tag },
      { bytes: 2e9, published: PUBLISHED_AT, tag: '1.2.0' }
    ])
    expect(visuals.replayable(import.meta.url, () => manifest)).toStrictEqual([kept('1.2.0')])
  })
})

describe('reading the release manifest', () => {
  it('fails by name where no release it lists carries its site', () => {
    const manifest = JSON.stringify([{ bytes: 2e9, has_site: false, published: PUBLISHED_AT, tag: '1.4.0' }])
    expect(() => visuals.replayable(import.meta.url, () => manifest)).toThrow(
      `no published release of ${projectFacts(import.meta.url).repository} up to `
    )
  })

  it('fails by name where reading the manifest fails, keeping its error as the cause', () => {
    const refused = new Error('ENOENT')
    expect(() =>
      visuals.replayable(import.meta.url, () => {
        throw refused
      })
    ).toThrow(
      expect.objectContaining({
        cause: refused,
        message: expect.stringMatching(/^cannot read release manifest /u)
      })
    )
  })

  it('reads the tracked static releases.json with zero gh subprocess calls', () => {
    const entries = visuals.replayable(import.meta.url)
    expect(entries.map(entry => entry.tag)).toContain('1.5.0')
    expect(entries.map(entry => entry.tag)).not.toContain('1.3.0')
  })
})
