import fs   from 'node:fs'
import path from 'node:path'

import { parse } from 'smol-toml'

import { repoRoot }      from './paths.ts'
import { requireString } from './require-string.ts'

export interface ProjectFacts {
  base        : string
  description : string
  homepage    : string
}

interface Manifest {
  project?: {
    description? : unknown
    urls?        : Record<string, unknown>
  }
}

/**
 * Reads what the site states about the project out of `pyproject.toml`, where
 * the base path the site is served under is the homepage's own path.
 */
export function projectFacts(metaUrl: string): ProjectFacts {
  const file        = path.join(repoRoot(metaUrl), 'pyproject.toml')
  const manifest    = parse(fs.readFileSync(file, 'utf8')) as Manifest
  const description = requireString(manifest.project?.description, `no project.description in ${file}`)
  const homepage    = requireHomepage(manifest.project?.urls?.Homepage, file)

  return { base: new URL(homepage).pathname, description, homepage }
}

// The base path and every address joined onto the homepage both depend on the closing slash.
function requireHomepage(value: unknown, file: string): string {
  const homepage = requireString(value, `no project.urls.Homepage in ${file}`)
  if (!homepage.endsWith('/')) throw new Error(`project.urls.Homepage in ${file} must end in a slash`)
  return homepage
}
