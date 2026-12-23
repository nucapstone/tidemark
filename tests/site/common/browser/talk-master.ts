import { hash, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs'
import path from 'node:path'

import * as paths from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { FOLDER } from '../../../../docs/.vitepress/lib/shared/talk/recording/tracks.ts'

/**
 * Pages puts the release asset in the build. In a checkout the same master
 * can sit in the cache shared by its worktrees. Verify the recording before playback.
 * Spec files run at once, so the copy lands under its own name first and is
 * renamed into place.
 */
export function stageRecording(): boolean {
  const file = path.join(paths.siteDir(import.meta.url), 'dist', FOLDER, RECORDING.file)
  const root = paths.repoRoot(import.meta.url)
  const cache = path.join('.cache', `talk-${RECORDING.talk}`, RECORDING.file)
  const parent = path.dirname(root)
  const files = [path.join(paths.publicDir(import.meta.url), FOLDER, RECORDING.file), path.join(root, cache)]
  if (path.basename(parent) === 'worktrees') files.push(path.join(path.dirname(parent), cache))
  const source = existsSync(file)
    ? file
    : (process.env.TIDEMARK_TALK_MASTER ?? files.find(candidate => existsSync(candidate)))
  if (!source) return false
  if (hash('sha256', readFileSync(source)) !== RECORDING.sha256) {
    throw new Error(`The talk master does not match the SHA-256 pinned for ${RECORDING.file}`)
  }
  if (source !== file) {
    mkdirSync(path.dirname(file), { recursive: true })
    const partial = `${file}.${randomUUID()}`
    copyFileSync(source, partial)
    renameSync(partial, file)
  }
  return true
}
