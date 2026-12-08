import fs   from 'node:fs'
import path from 'node:path'

import { type Plugin, type ViteDevServer, runnerImport } from 'vite'

import type { Talk }                                    from '../../../classroom/presentations/deck/deck.ts'
import { projectFacts }                                from '../shared/site/manifest.ts'
import { docsDir }                                     from '../shared/site/paths.ts'
import { RECORDING }                                   from '../shared/talk/recorded.ts'
import { captions, chapters, problems, track }         from '../shared/talk/recording.ts'
import { TRACKS }                                      from '../shared/talk/tracks.ts'

/**
 * Reads the talk the recording was recorded from, the name of each slide
 * and the beats it holds, through Vite's module runner under the definitions
 * the talk's own build gives it.
 *
 * Args:
 *   metaUrl: Where the configuration sits.
 */
async function slidesOf(metaUrl: string): Promise<{ beats: number[], names: string[] }> {
  const { host, repository } = projectFacts(metaUrl)
  const root                 = path.join(docsDir(metaUrl), 'classroom', 'presentations', RECORDING.talk)
  const { module }           = await runnerImport<{ TALK: Talk }>(path.join(root, 'talk', 'talk.ts'), {
    define: {
      'import.meta.env.TIDEMARK_HOST'       : JSON.stringify(host),
      'import.meta.env.TIDEMARK_REPOSITORY' : JSON.stringify(new URL(repository).pathname.slice(1))
    },
    logLevel : 'silent',
    root     : root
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
  const held = new Map<string, () => Promise<string>>()
  const made = async (): Promise<Record<string, string>> => {
    const { beats, names } = await slidesOf(metaUrl)
    const found            = problems(RECORDING, beats)
    if (found.length > 0) throw new Error(`the recording of ${RECORDING.talk} disagrees with its talk: ${found.join('; ')}`)
    return {
      [TRACKS.captions] : track(captions(RECORDING)),
      [TRACKS.chapters] : track(chapters(RECORDING, names))
    }
  }
  let writing: Promise<Record<string, string>> | undefined
  const written = (): Promise<Record<string, string>> => writing ??= made()
  for (const file of Object.values(TRACKS)) held.set(file, async () => (await written())[file]!)
  return {
    configureServer(server: ViteDevServer) {
      server.middlewares.use((request, response, next) => {
        const text = held.get(request.url?.slice(server.config.base.length) ?? '')
        if (text === undefined) return next()
        text().then(vtt => response.setHeader('Content-Type', 'text/vtt; charset=utf-8').end(vtt), next)
      })
    },
    name: 'tidemark-recording',
    async writeBundle(options) {
      if (this.environment.name !== 'client') return
      await Promise.all([...held].map(async ([file, text]) => {
        const target = path.join(options.dir!, file)
        fs.mkdirSync(path.dirname(target), { recursive: true })
        await fs.promises.writeFile(target, await text())
      }))
    }
  }
}
