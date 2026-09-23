import fs   from 'node:fs'
import path from 'node:path'

import { parse } from 'smol-toml'

import { repoRoot }      from './paths.ts'
import { requireString } from './require-string.ts'

interface Manifest {
  project?: {
    authors?     : unknown
    description? : unknown
    urls?        : Record<string, unknown>
  }
}

export interface ProjectFacts {
  authors     : readonly string[]
  base        : string
  description : string
  homepage    : string
}

/**
 * The name of every author the manifest lists, which the citation is held to.
 */
function requireAuthors(value: unknown, file: string): string[] {
  const listed = Array.isArray(value) ? value as { name?: unknown }[] : []
  if (listed.length === 0) throw new Error(`no project.authors in ${file}`)
  return listed.map(author => requireString(author.name, `an author in ${file} carries no name`))
}

// The base path and every address joined onto the homepage both depend on the closing slash.
function requireHomepage(value: unknown, file: string): string {
  const homepage = requireString(value, `no project.urls.Homepage in ${file}`)
  if (!homepage.endsWith('/')) throw new Error(`project.urls.Homepage in ${file} must end in a slash`)
  return homepage
}

/**
 * Reads what the site states about the project out of `pyproject.toml`, where
 * the base path the site is served under is the homepage's own path.
 */
export function projectFacts(metaUrl: string): ProjectFacts {
  const file        = path.join(repoRoot(metaUrl), 'pyproject.toml')
  const manifest    = parse(fs.readFileSync(file, 'utf8')) as Manifest
  const authors     = requireAuthors(manifest.project?.authors, file)
  const description = requireString(manifest.project?.description, `no project.description in ${file}`)
  const homepage    = requireHomepage(manifest.project?.urls?.Homepage, file)

  return { authors, base: new URL(homepage).pathname, description, homepage }
}
