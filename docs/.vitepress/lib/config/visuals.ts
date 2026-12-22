import { execFileSync } from 'node:child_process'

import type { DefaultTheme, MarkdownRenderer } from 'vitepress'

import type { Provenance, Replayable, Visual } from '../shared/sandbox/schemas.ts'
import { RELEASES_MANIFEST, projectFacts, readReleasesManifest } from '../shared/site/manifest.ts'
import { pagesDir, repoRoot, siteDir } from '../shared/site/paths.ts'
import { readingOrder } from '../shared/site/routes.ts'
import { type Scanned, readOf, scanned } from './lineage.ts'
import { PlacedPage } from './placed.ts'
import { rendering } from './rendering.ts'
import { weighing } from './weighing.ts'

/**
 * One release entry stored in the tracked static `releases.json` manifest.
 */
interface Listed {
  bytes: number
  has_site?: boolean
  published: string
  tag: string
}

/**
 * Reads the static `releases.json` manifest as UTF-8 JSON text.
 */
export type Listing = (manifestPath: string) => string

/**
 * The theme's configuration as the site sets it, the default theme's beside
 * where the build stands and the releases a replay can rebuild, newest first.
 */
export type Themed = DefaultTheme.Config & { provenance: Provenance; replayable: Replayable[] }

/**
 * Each published release the replay picker leaves out. Linux and macOS treat
 * some observations of 1.3.0 differently, nine of them in the passes its tables
 * use, and no replay of it from an empty directory has passed on both.
 */
export const FAILING: ReadonlySet<string> = new Set(['1.3.0'])

/**
 * Compares release numbers one part at a time so 1.10.0 follows 1.9.0.
 */
export function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number)
  const b = right.split('.').map(Number)
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/**
 * Reads the static `releases.json` file from disk without invoking `gh` or
 * reaching the network.
 */
const listed: Listing = metaUrl => readReleasesManifest(metaUrl)

/**
 * Every visual the site places, in the order a reader meets them, each where it
 * first stands, beside the data its modules read through the module graph
 * `scan` traces, which is the one list of visuals the site holds.
 *
 * Args:
 *   md      : A renderer of the site's pages, which gives each heading its id.
 *   srcDir  : The folder the site's pages sit in.
 *   sidebar : The sidebar the configuration builds, whose order the list keeps.
 *   scan    : The module graph of the registries every visual is drawn from.
 */
function placedVisuals(
  md: MarkdownRenderer,
  srcDir: string,
  sidebar: DefaultTheme.SidebarMulti,
  scan: Scanned
): Visual[] {
  const placed = readingOrder(sidebar).flatMap(page => PlacedPage.read(md, srcDir, page).visuals)
  return [...Map.groupBy(placed, visual => visual.key).values()].map(([first]) => {
    const { at: _at, ...visual } = first!
    const read = readOf(scan, visual.key)
    return Object.assign(visual, {
      data: read.data,
      valued: read.table === 'own' || (read.table === 'region' && visual.wraps)
    })
  })
}

/** Read all published tags, including releases excluded from replay. */
function releasesOf(metaUrl: string, read: Listing): Listed[] {
  const manifestPath = `${repoRoot(metaUrl)}/${RELEASES_MANIFEST}`
  let raw: string
  try {
    raw = read(metaUrl)
  } catch (error) {
    throw new Error(`cannot read release manifest ${manifestPath}`, { cause: error })
  }
  const parsed = JSON.parse(raw) as Listed[] | { releases?: Listed[] }
  return Array.isArray(parsed) ? parsed : (parsed.releases ?? [])
}

/**
 * Reads the releases a replay can rebuild and compare from the tracked static
 * `releases.json` manifest, keeping each release up to the version
 * `pyproject.toml` records that carries its built site and that `FAILING`
 * leaves in, newest first, with zero build-time GitHub API calls.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   read    : Reader returning the UTF-8 contents of `releases.json`.
 *
 * Raises:
 *   Error: Where reading `releases.json` fails, or no listed release is
 *     replayable up to the manifest version.
 */
export function replayable(metaUrl: string, read: Listing = listed): Replayable[] {
  const { repository, version } = projectFacts(metaUrl)
  const releases = releasesOf(metaUrl, read)
    .filter(
      ({ has_site: hasSite, tag }) => hasSite !== false && !FAILING.has(tag) && compareVersions(tag, version) <= 0
    )
    .toSorted((a, b) => compareVersions(b.tag, a.tag))
    .map(({ bytes, published, tag }) => ({ bytes, published, tag }))
  if (releases.length === 0) {
    throw new Error(`no published release of ${repository} up to ${version} carries site.tar`)
  }
  return releases
}

/**
 * Each name a page's `html` sets on a visual or on a stamp, beside how many
 * times it does.
 */
const named = (html: string, attribute: 'data-stamp' | 'data-visual'): Map<string, number> =>
  new Map(
    [...Map.groupBy(html.matchAll(new RegExp(`${attribute}="([^"]+)"`, 'gv')), match => match[1]!)].map(
      ([name, matches]) => [name, matches.length]
    )
  )

/**
 * Checks that the page `id` the build writes as `html` sets each stamp at
 * most once for each visual drawing it.
 *
 * Raises:
 *   Error: Where a stamp stands more often than its visual on the page.
 */
export function stampedOnce(html: string, id: string): void {
  const visuals = named(html, 'data-visual')
  const doubled = [...named(html, 'data-stamp')].filter(([name, count]) => count > (visuals.get(name) ?? 0))
  if (doubled.length > 0)
    throw new Error(`${id} stamps ${doubled.map(([name]) => name).join(', ')} more often than it draws it`)
}

/**
 * Reads where the site's build stands, meaning the commit `git` names for the
 * checkout, the repository `pyproject.toml` names, the version it records,
 * which names the release carrying the commit's data, whether the release
 * manifest lists that version, and every visual the site
 * places beside the data each reads, beside the module graph of the registries
 * each visual and its card are drawn from and the plugin that weighs each
 * visual's chunks in the client's build.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   sidebar : The sidebar the configuration builds.
 */
export async function provenance(
  metaUrl: string,
  sidebar: DefaultTheme.SidebarMulti
): Promise<{ built: Provenance; scan: Scanned; weighed: ReturnType<typeof weighing> }> {
  const root = repoRoot(metaUrl)
  const srcDir = pagesDir(metaUrl)
  const scan = await scanned(siteDir(metaUrl))
  const visuals = await rendering(srcDir, md => placedVisuals(md, srcDir, sidebar, scan))
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const facts = projectFacts(metaUrl)
  return {
    built: {
      commit: commit,
      published: releasesOf(metaUrl, listed).some(({ tag }) => tag === facts.version),
      release: facts.version,
      repository: facts.repository,
      visuals: visuals
    },
    scan: scan,
    weighed: weighing(scan, visuals, root, commit)
  }
}
