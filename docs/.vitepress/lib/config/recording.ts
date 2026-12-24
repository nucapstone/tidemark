import fs from 'node:fs'
import path from 'node:path'

import { type Plugin, type ViteDevServer, runnerImport } from 'vite'

import type { Talk } from '../../../classroom/presentations/deck/talk.ts'
import { projectFacts } from '../shared/site/manifest.ts'
import { docsDir } from '../shared/site/paths.ts'
import { RECORDING } from '../shared/talk/recording/recorded.ts'
import { captions, chapters, problems, track } from '../shared/talk/recording/recording.ts'
import { TALK_SHEET, TRACKS } from '../shared/talk/recording/tracks.ts'
import { compileTalkSheet } from './talk-sheet.ts'

/** The chunk a client build writes for the talk's player. */
const PLAYER = /\/talk\.[\w-]{8}\.js$/u

/**
 * Names what an import of the chunk at `filename` preloads, which for the
 * talk's player is its stylesheets alone, leaving the player's chunk to import
 * each script itself.
 */
function preloaded(filename: string, deps: string[]): string[] {
  return PLAYER.test(filename) ? deps.filter(dep => dep.endsWith('.css')) : deps
}

/**
 * The facts the closing slide names that the package's manifest declares, as
 * the talk's own build defines them.
 *
 * Args:
 *   metaUrl: Where the configuration sits.
 */
export function talkDefines(metaUrl: string): Record<string, string> {
  const { host, repository } = projectFacts(metaUrl)
  return {
    'import.meta.env.TIDEMARK_HOST': JSON.stringify(host),
    'import.meta.env.TIDEMARK_REPOSITORY': JSON.stringify(new URL(repository).pathname.slice(1))
  }
}

/**
 * Reads the talk the recording was recorded from, the name of each slide
 * and the beats it holds, through Vite's module runner under the definitions
 * the talk's own build gives it.
 *
 * Args:
 *   metaUrl: Where the configuration sits.
 */
async function slidesOf(metaUrl: string): Promise<{ beats: number[]; names: string[] }> {
  const root = path.join(docsDir(metaUrl), 'classroom', 'presentations', RECORDING.talk)
  const { module } = await runnerImport<{ TALK: Talk }>(path.join(root, 'talk', 'talk.ts'), {
    define: talkDefines(metaUrl),
    logLevel: 'silent',
    root: root
  })
  const slides = module.TALK.slides.map(({ slide }) => slide)
  return { beats: slides.map(slide => slide.beats.length), names: slides.map(slide => slide.name) }
}

/**
 * Writes the recording's two WebVTT tracks from its inputs and the talk it was
 * recorded from, the chapters titled by the talk's slides and the captions by
 * the transcript, and serves each from the site's own origin, under the
 * dev server while a page is edited and beside the built site once the
 * client's build is written. A recording whose inputs disagree with its talk
 * fails the build.
 *
 * Args:
 *   metaUrl: Where the configuration sits.
 */
export function recorded(metaUrl: string): Plugin {
  const types: Readonly<Record<string, string>> = {
    [TALK_SHEET]: 'text/css; charset=utf-8',
    [TRACKS.captions]: 'text/vtt; charset=utf-8',
    [TRACKS.chapters]: 'text/vtt; charset=utf-8'
  }
  const made = async (): Promise<Record<string, string>> => {
    const [{ beats, names }, sheet] = await Promise.all([slidesOf(metaUrl), compileTalkSheet(docsDir(metaUrl))])
    const found = problems(RECORDING, beats)
    if (found.length > 0)
      throw new Error(`the recording of ${RECORDING.talk} disagrees with its talk: ${found.join('; ')}`)
    return {
      [TALK_SHEET]: sheet,
      [TRACKS.captions]: track(captions(RECORDING)),
      [TRACKS.chapters]: track(chapters(RECORDING, names))
    }
  }
  let writing: Promise<Record<string, string>> | undefined
  const written = (): Promise<Record<string, string>> => (writing ??= made())
  return {
    config: () => ({ build: { modulePreload: { resolveDependencies: preloaded } } }),
    configureServer(server: ViteDevServer) {
      server.middlewares.use((request, response, next) => {
        const file = request.url?.slice(server.config.base.length) ?? ''
        const type = types[file]
        if (!type) return next()
        written().then(assets => response.setHeader('Content-Type', type).end(assets[file]), next)
      })
    },
    name: 'tidemark-recording',
    async writeBundle(options) {
      if (this.environment.name !== 'client') return
      await Promise.all(
        Object.entries(await written()).map(async ([file, text]) => {
          const target = path.join(options.dir!, file)
          await fs.promises.mkdir(path.dirname(target), { recursive: true })
          await fs.promises.writeFile(target, text)
        })
      )
    }
  }
}
