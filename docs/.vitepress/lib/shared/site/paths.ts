import fs                from 'node:fs'
import path              from 'node:path'
import { fileURLToPath } from 'node:url'

import { PAGES_DIR } from './constants.ts'

export function cacheDir(metaUrl: string, name: string): string {
  return path.join(repoRoot(metaUrl), '.cache', name)
}

export function docsDir(metaUrl: string): string {
  return path.join(repoRoot(metaUrl), 'docs')
}

/**
 * The folder the package ships its faces in, one directory per family, which
 * the preview cards set their words from.
 */
export function fontsDir(metaUrl: string): string {
  return path.join(repoRoot(metaUrl), 'src', 'tidemark', 'site', 'identity', 'fonts')
}

export function pagesDir(metaUrl: string): string {
  return path.join(docsDir(metaUrl), PAGES_DIR)
}

export function publicDir(metaUrl: string): string {
  return path.join(docsDir(metaUrl), 'public')
}

export function repoRoot(metaUrl: string): string {
  let directory = path.dirname(fileURLToPath(metaUrl))
  while (!fs.existsSync(path.join(directory, '.git'))) {
    const parent = path.dirname(directory)
    if (parent === directory) throw new Error(`no repository root above ${metaUrl}`)
    directory = parent
  }
  return directory
}

/**
 * The folder `.vitepress` holding the configuration, the theme, and the suite.
 */
export function siteDir(metaUrl: string): string {
  return path.join(docsDir(metaUrl), '.vitepress')
}
