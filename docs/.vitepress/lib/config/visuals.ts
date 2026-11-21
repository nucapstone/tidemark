import { execFileSync } from 'node:child_process'

import type { DefaultTheme, MarkdownRenderer } from 'vitepress'

import type { Provenance, Replayable, Visual } from '../shared/sandbox/schemas.ts'
import { projectFacts }                        from '../shared/site/manifest.ts'
import { pagesDir, repoRoot, siteDir }         from '../shared/site/paths.ts'
import { readingOrder }                        from '../shared/site/routes.ts'
import { type Scanned, readOf, scanned }       from './lineage.ts'
import { PlacedPage }                          from './placed.ts'
import { rendering }                           from './rendering.ts'
import { weighing }                            from './weighing.ts'

/**
 * One release as the GitHub API lists it, trimmed by `FIELDS` to what the
 * overview reads. A draft's `published` is null, so `replayable` drops drafts
 * before it reads one.
 */
interface Listed {
  assets     : { name: string, size: number }[]
  draft      : boolean
  prerelease : boolean
  published  : string
  tag        : string
}

/**
 * Lists the releases of the repository `slug` names, one JSON object per line
 * in the shape `Listed` declares.
 */
export type Listing = (slug: string) => string

/**
 * The theme's configuration as the site sets it, the default theme's beside
 * where the build stands and the releases a replay can rebuild, newest first.
 */
export type Themed = DefaultTheme.Config & { provenance: Provenance, replayable: Replayable[] }

/**
 * Each published release whose replay fails `data:compare --check` and
 * `data:measure --check` at its own tag, since its tars hold readings a source
 * revised after the tag pinned them, which no reader is offered.
 */
export const FAILING: ReadonlySet<string> = new Set(['1.3.0'])
/**
 * The `jq` filter trimming each release the API lists to the fields `Listed`
 * declares.
 */
const FIELDS = '.[] | {assets: [.assets[] | {name, size}], draft, prerelease, published: .published_at, '
             + 'tag: .tag_name}'
/**
 * The asset a release carries its built site in.
 */
const SITE = 'site.tar'
/**
 * Orders two versions by each of their numbers in turn, so `1.10.0` follows
 * `1.9.0`.
 */
const VERSIONS = new Intl.Collator('en', { numeric: true })

/**
 * Lists every page of the releases of `slug` through `gh api`, which reads
 * `GH_TOKEN` or the saved login.
 */
const listed: Listing = slug =>
  execFileSync('gh', ['api', `repos/${slug}/releases`, '--paginate', '--jq', FIELDS], { encoding: 'utf8' })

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
  md      : MarkdownRenderer,
  srcDir  : string,
  sidebar : DefaultTheme.SidebarMulti,
  scan    : Scanned
): Visual[] {
  const placed = readingOrder(sidebar).flatMap(page => PlacedPage.read(md, srcDir, page).visuals)
  return [...Map.groupBy(placed, visual => visual.key).values()].map(([first]) => {
    const { at: _at, ...visual } = first!
    const read                   = readOf(scan, visual.key)
    return Object.assign(visual, { data: read.data, valued: read.table === 'own' || read.table === 'region' && visual.wraps })
  })
}

/**
 * Whether `PUBLISHED` names `version`, as the `🌊 Pages` run `gha:roll` starts
 * once it has published the release of that version does.
 */
export const publishedOf = (version: string): boolean => process.env.PUBLISHED === version

/**
 * Reads the releases a replay can rebuild and compare, meaning each published
 * release up to the version `pyproject.toml` records that carries its built
 * site and that `FAILING` leaves in, newest first, beside the bytes its assets
 * take and when GitHub published it.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   list    : What lists the repository's releases.
 *
 * Raises:
 *   Error: Where `list` fails, or no release it lists is replayable.
 */
export function replayable(metaUrl: string, list: Listing = listed): Replayable[] {
  const { repository, version } = projectFacts(metaUrl)
  let printed: string
  try {
    printed = list(new URL(repository).pathname.slice(1))
  } catch (error) {
    throw new Error(`gh cannot list the releases of ${repository}`, { cause: error })
  }
  const releases = printed.split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line) as Listed)
    .filter(({ assets, draft, prerelease, tag }) =>
      !draft && !prerelease && !FAILING.has(tag) && VERSIONS.compare(tag, version) <= 0
      && assets.some(({ name }) => name === SITE))
    .toSorted((a, b) => VERSIONS.compare(b.tag, a.tag))
    .map(({ assets, published, tag }) =>
      ({ bytes: assets.reduce((sum, { size }) => sum + size, 0), published, tag }))
  if (releases.length === 0) {
    throw new Error(`no published release of ${repository} up to ${version} carries ${SITE}`)
  }
  return releases
}

/**
 * Each name a page's `html` sets on a visual or on a stamp, beside how many
 * times it does.
 */
const named = (html: string, attribute: 'data-stamp' | 'data-visual'): Map<string, number> =>
  new Map([...Map.groupBy(html.matchAll(new RegExp(`${attribute}="([^"]+)"`, 'gv')), match => match[1]!)]
    .map(([name, matches]) => [name, matches.length]))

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
  if (doubled.length > 0) throw new Error(`${id} stamps ${doubled.map(([name]) => name).join(', ')} more often than it draws it`)
}

/**
 * Reads where the site's build stands, meaning the commit `git` names for the
 * checkout, the repository `pyproject.toml` names, the version it records,
 * which names the release carrying the commit's data, whether that release is
 * published, and every visual the site places beside the data each reads,
 * beside the module graph of the registries each visual and its card are drawn
 * from and the plugin that weighs each visual's chunks in the client's build.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   sidebar : The sidebar the configuration builds.
 */
export async function provenance(
  metaUrl : string,
  sidebar : DefaultTheme.SidebarMulti
): Promise<{ built: Provenance, scan: Scanned, weighed: ReturnType<typeof weighing> }> {
  const root    = repoRoot(metaUrl)
  const srcDir  = pagesDir(metaUrl)
  const scan    = await scanned(siteDir(metaUrl))
  const visuals = await rendering(srcDir, md => placedVisuals(md, srcDir, sidebar, scan))
  const commit  = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const facts   = projectFacts(metaUrl)
  return {
    built: {
      commit     : commit,
      published  : publishedOf(facts.version),
      release    : facts.version,
      repository : facts.repository,
      visuals    : visuals
    },
    scan    : scan,
    weighed : weighing(scan, visuals, root, commit)
  }
}

