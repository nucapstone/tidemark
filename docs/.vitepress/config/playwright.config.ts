import { hash }                           from 'node:crypto'
import { once }                           from 'node:events'
import { existsSync, readFileSync }       from 'node:fs'
import { type AddressInfo, createServer } from 'node:net'
import path                               from 'node:path'

import { defineConfig } from '@playwright/test'

import * as paths    from '../lib/shared/site/paths.ts'
import { RECORDING } from '../lib/shared/talk/recorded.ts'
import { FOLDER }    from '../lib/shared/talk/tracks.ts'

const ENGINES = ['chromium', 'firefox', 'webkit'] as const
const SCHEMES = ['light', 'dark'] as const

/**
 * Pages puts the release asset in the build. In a checkout the same master
 * can sit in the cache shared by its worktrees. Verify it before the site's
 * server copies it, leaving any recording already in the build for the test.
 */
function master(): string | undefined {
  const root   = paths.repoRoot(import.meta.url)
  const cache  = path.join('.cache', `talk-${RECORDING.talk}`, RECORDING.file)
  const parent = path.dirname(root)
  const files  = [path.join(paths.publicDir(import.meta.url), FOLDER, RECORDING.file), path.join(root, cache)]
  if (path.basename(parent) === 'worktrees') files.push(path.join(path.dirname(parent), cache))
  const source = process.env.TIDEMARK_TALK_MASTER ?? files.find(file => existsSync(file))
  if (!source) return undefined
  if (hash('sha256', readFileSync(source)) !== RECORDING.sha256) {
    throw new Error(`The talk master does not match the SHA-256 pinned for ${RECORDING.file}`)
  }
  return path.resolve(source)
}

/**
 * Reserves a port the system holds free, which keeps runs in several checkouts
 * of the repository off one another's server.
 */
async function freePort(): Promise<string> {
  const probe = createServer().listen(0)
  await once(probe, 'listening')
  const { port } = probe.address() as AddressInfo
  probe.close()
  await once(probe, 'close')
  return String(port)
}

// Each worker loads this file again and reads the port the first load chose from the environment it inherits.
const port    = (process.env.TIDEMARK_SITE_PORT ??= await freePort())
const baseURL = `http://localhost:${port}`

const folder = path.join(paths.siteDir(import.meta.url), 'dist', FOLDER)
const file   = path.join(folder, RECORDING.file)
const source = existsSync(file) ? undefined : master()
if (source) process.env.TIDEMARK_TALK_MASTER = source
const stage = source ? 'mkdir -p "$TALK_FOLDER" && cp -n "$TALK_SOURCE" "$TALK_FILE" && ' : ''

export default defineConfig({
  forbidOnly    : true,
  fullyParallel : true,
  outputDir     : paths.cacheDir(import.meta.url, 'playwright-test'),
  projects      : [
    ...SCHEMES.map(scheme => ({ name: scheme, testMatch: ['axe.spec.ts', 'previews.spec.ts'], use: { colorScheme: scheme } })),
    { name: 'width', testMatch: ['picker.spec.ts', 'tuning.spec.ts', 'width.spec.ts'], use: { colorScheme: 'light' } },

    // The talk plays in each engine, none of which reads the flags another sets, so each launches with none.
    ...ENGINES.map(engine => ({
      name      : `talk-${engine}`,
      testMatch : 'talk.spec.ts',
      use       : { browserName: engine, colorScheme: 'light' as const, launchOptions: {} }
    }))
  ],
  reporter      : '../../../tests/site/common/browser/reporter.ts',
  testDir       : '../../../tests/site/browser',

  use: {
    baseURL        : baseURL,
    contextOptions : { reducedMotion: 'reduce' },
    screenshot     : 'off',
    trace          : 'off',
    video          : 'off',

    launchOptions: {
      // The resolver refuses every host but the local server, and a route in its place turns the cache off.
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', '--mute-audio']
    }
  },

  webServer: {
    command : `${stage}node_modules/.bin/vitepress serve --port ${port}`,
    env     : { TALK_FILE: file, TALK_FOLDER: folder, TALK_SOURCE: source ?? '' },
    cwd     : paths.docsDir(import.meta.url),
    timeout : 180_000,
    url     : baseURL
  }
})
