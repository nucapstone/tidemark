import { execFileSync } from 'node:child_process'

import type { DefaultTheme, MarkdownRenderer } from 'vitepress'

import type { Provenance, Visual }       from '../shared/sandbox/schemas.ts'
import { projectFacts }                  from '../shared/site/manifest.ts'
import { pagesDir, repoRoot, siteDir }   from '../shared/site/paths.ts'
import { readingOrder }                  from '../shared/site/routes.ts'
import { type Scanned, readOf, scanned } from './lineage.ts'
import { PlacedPage }                    from './placed.ts'
import { rendering }                     from './rendering.ts'
import { weighing }                      from './weighing.ts'

/**
 * The theme's configuration as the site sets it, the default theme's beside
 * where the build stands.
 */
export type Themed = DefaultTheme.Config & { provenance: Provenance }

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
    return Object.assign(visual, { data: read.data, valued: read.valued && visual.wraps })
  })
}

/**
 * The version a commit records while no published release carries it, or
 * nothing where `PUBLISHED` names that version, as the `🌊 Pages` run `gha:roll`
 * starts once it has published the release does.
 */
export const unreleasedOf = (version: string): string | null =>
  process.env.PUBLISHED === version ? null : version

/**
 * Reads where the site's build stands, meaning the commit `git` names for the
 * checkout, the repository `pyproject.toml` names, the version it records
 * while no published release carries it, and every visual the site
 * places beside the data each reads, beside the module graph of the registries
 * each visual and its card are drawn from and the plugin that weighs each
 * visual's chunks in the client's build.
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
      repository : facts.repository,
      unreleased : unreleasedOf(facts.version),
      visuals    : visuals
    },
    scan    : scan,
    weighed : weighing(scan, visuals, root, commit)
  }
}

