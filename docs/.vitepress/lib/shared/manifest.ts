import fs   from 'node:fs'
import path from 'node:path'

import { parse } from 'smol-toml'

import { repoRoot }      from './paths.ts'
import { requireString } from './require-string.ts'

export interface ProjectFacts {
  description : string
  homepage    : string
}

interface Manifest {
  project?: {
    description? : unknown
    urls?        : Record<string, unknown>
  }
}

export function projectFacts(metaUrl: string): ProjectFacts {
  const file     = path.join(repoRoot(metaUrl), 'pyproject.toml')
  const manifest = parse(fs.readFileSync(file, 'utf8')) as Manifest
  return {
    description : requireString(
      manifest.project?.description,
      `no project.description in ${file}`
    ),
    homepage : requireDirectory(
      requireString(manifest.project?.urls?.Homepage, `no project.urls.Homepage in ${file}`),
      file
    )
  }
}

// The base path and every address joined onto the homepage both depend on the closing slash.
function requireDirectory(homepage: string, file: string): string {
  if (!homepage.endsWith('/')) throw new Error(`project.urls.Homepage in ${file} must end in a slash`)
  return homepage
}
