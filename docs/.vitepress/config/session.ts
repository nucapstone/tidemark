import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { preview } from 'vite'
import type { TestProject } from 'vitest/node'

import { docsDir } from '../lib/shared/site/paths.ts'

declare module 'vitest' {
  interface ProvidedContext {
    site: { origin: string; socket: string }
  }
}

const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

const allowed = (path: string) => !path.split(/[/\\]/u).some(part => part.toLowerCase() === 'library')

function executable() {
  const override = process.env.AGENT_BROWSER_EXECUTABLE_PATH
  const paths = override
    ? [resolve(override)]
    : [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        resolve(process.env.ProgramFiles ?? 'C:/Program Files', 'Google/Chrome/Application/chrome.exe')
      ]
  const path = paths.find(candidate => allowed(candidate) && existsSync(candidate) && allowed(realpathSync(candidate)))
  if (!path) throw new Error('Set AGENT_BROWSER_EXECUTABLE_PATH to Chrome, Chromium, or the Chrome headless shell')
  return path
}

function session() {
  const { HOME, PATH, SystemRoot, TEMP, TMPDIR, USERPROFILE } = process.env
  const env = { HOME, PATH, SystemRoot, TEMP, TMPDIR, USERPROFILE, AGENT_BROWSER_EXECUTABLE_PATH: executable() }
  // Chrome on Linux moves text between subpixel and gray smoothing from one paint to the next.
  const smoothing = '--disable-lcd-antialiasing,--mute-audio'
  const flags = process.platform === 'linux' && process.env.CI ? `${smoothing},--no-sandbox` : smoothing
  const config = fileURLToPath(new URL('./agent-browser.json', import.meta.url))
  const args = ['--config', config, '--session', randomUUID(), '--args', flags]
  return (...command: string[]) =>
    execFileSync('agent-browser', [...args, ...command], {
      encoding: 'utf8',
      env,
      timeout: 30_000
    }).trim()
}

/** Own the daemon in the main process, including while Vitest stops its workers. */
export default async function setup(project: TestProject) {
  const run = session()
  const server = await preview({
    appType: 'mpa',
    build: { outDir: '.vitepress/dist' },
    configFile: false,
    preview: { host: '127.0.0.1', port: 0 },
    root: docsDir(import.meta.url)
  })

  function close() {
    run('close')
    process.off('exit', close)
    for (const signal of signals) process.off(signal, interrupt)
  }

  function interrupt(signal: NodeJS.Signals) {
    try {
      close()
    } finally {
      if (!process.listenerCount(signal)) process.kill(process.pid, signal)
    }
  }

  async function teardown() {
    try {
      if (process.listeners('exit').includes(close)) close()
    } finally {
      await server.close()
    }
  }

  process.once('exit', close)
  for (const signal of signals) process.prependOnceListener(signal, interrupt)
  try {
    run('open', 'about:blank')
    const socket = run('get', 'cdp-url')
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Missing preview port')
    project.provide('site', { origin: `http://127.0.0.1:${address.port}`, socket })
    return teardown
  } catch (error) {
    await teardown()
    throw error
  }
}
