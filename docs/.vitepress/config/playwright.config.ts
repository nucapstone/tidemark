import { once }                           from 'node:events'
import { type AddressInfo, createServer } from 'node:net'

import { defineConfig } from '@playwright/test'

import { cacheDir, docsDir } from '../lib/shared/site/paths.ts'
import { RECORDING }         from '../lib/shared/talk/recorded.ts'
import { FOLDER }            from '../lib/shared/talk/tracks.ts'

const ENGINES = ['chromium', 'firefox', 'webkit'] as const
const SCHEMES = ['light', 'dark'] as const
/**
 * The recording the talk page plays under test, a short placeholder a release
 * stands in for, copied beside the built site unless a recording is already
 * there.
 */
const PLACEHOLDER = '../tests/site/common/browser/media/placeholder.webm'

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

export default defineConfig({
  forbidOnly    : true,
  fullyParallel : true,
  outputDir     : cacheDir(import.meta.url, 'playwright-test'),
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
    command : `mkdir -p .vitepress/dist/${FOLDER} && cp -n ${PLACEHOLDER} .vitepress/dist/${FOLDER}/${RECORDING.file}; `
            + `node_modules/.bin/vitepress serve --port ${port}`,
    cwd     : docsDir(import.meta.url),
    timeout : 180_000,
    url     : baseURL
  }
})
