import fs   from 'node:fs'
import path from 'node:path'

import { parse } from 'smol-toml'

import { repoRoot }      from './paths.ts'
import { requireString } from './require-string.ts'

interface Manifest {
  project?: {
    description? : unknown
    urls?        : Record<string, unknown>
    version?     : unknown
  }
  tool?: {
    coverage?: {
      html?   : { extra_css?: unknown }
      report? : { fail_under?: unknown }
    }
  }
}

export interface ProjectFacts {
  base        : string
  description : string
  gate        : number
  homepage    : string
  host        : string
  repository  : string
  sheet       : string
  version     : string
}

/**
 * The coverage below which a suite fails, which the manifest sets for the
 * package's suite and the site's suite takes as well.
 */
function requireGate(value: unknown, file: string): number {
  if (typeof value !== 'number') throw new Error(`no tool.coverage.report.fail_under in ${file}`)
  return value
}

// The base path and every address joined onto the homepage both depend on the closing slash.
function requireHomepage(value: unknown, file: string): string {
  const homepage = requireString(value, `no project.urls.Homepage in ${file}`)
  if (!homepage.endsWith('/')) throw new Error(`project.urls.Homepage in ${file} must end in a slash`)
  return homepage
}

/**
 * Path below the repository root holding the tracked static release manifest.
 */
export const RELEASES_MANIFEST = 'docs/.vitepress/lib/rendered/releases.json'

/**
 * Reads the tracked static `releases.json` manifest from disk with zero
 * build-time GitHub authentication.
 */
export function readReleasesManifest(metaUrl: string): string {
  return fs.readFileSync(path.join(repoRoot(metaUrl), RELEASES_MANIFEST), 'utf8')
}

/**
 * Reads what the site states about the project out of `pyproject.toml`, where
 * the base path the site is served under is the homepage's own path and the
 * host it is served from is the homepage's own host, beside the address the
 * repository is cloned from, the version the package declares, the coverage
 * gate, and the stylesheet both suites' reports take.
 */
export function projectFacts(metaUrl: string): ProjectFacts {
  const root               = repoRoot(metaUrl)
  const file               = path.join(root, 'pyproject.toml')
  const manifest           = parse(fs.readFileSync(file, 'utf8')) as Manifest
  const coverage           = manifest.tool?.coverage
  const homepage           = requireHomepage(manifest.project?.urls?.Homepage, file)
  const { host, pathname } = new URL(homepage)
  const sheet              = requireString(coverage?.html?.extra_css, `no tool.coverage.html.extra_css in ${file}`)

  return {
    base        : pathname,
    description : requireString(manifest.project?.description, `no project.description in ${file}`),
    gate        : requireGate(coverage?.report?.fail_under, file),
    homepage    : homepage,
    host        : host,
    repository  : requireString(manifest.project?.urls?.Repository, `no project.urls.Repository in ${file}`),
    sheet       : path.join(root, sheet),
    version     : requireString(manifest.project?.version, `no project.version in ${file}`)
  }
}
