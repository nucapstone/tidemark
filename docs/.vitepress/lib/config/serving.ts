import fs   from 'node:fs'
import path from 'node:path'

import { type Connect, type Plugin, type ViteDevServer, send } from 'vite'

import { REPLAY }            from '../shared/sandbox/replay.ts'
import { cacheDir, siteDir } from '../shared/site/paths.ts'
import type { Previews }     from './head.ts'
import { styled }            from './plugins.ts'

/**
 * Where a replay's rebuild holds `replay.json`, beneath the folder
 * `site:replay` keeps each replay in under `.cache/replay/`, one for each tag
 * and one for the working tree, as `Replay.found` in
 * `src/tidemark/tooling/repo/replays.py` places it.
 */
const FOUND = `*/repo/docs/.vitepress/dist/${REPLAY}`

/**
 * Locates the `replay.json` the newest replay under `replays` wrote.
 *
 * Returns:
 *   The file's path, or `undefined` where no replay wrote one.
 */
export const lastReplay = (replays: string): string | undefined => fs.globSync(FOUND, { cwd: replays })
  .map(found => path.join(replays, found))
  .toSorted((one, other) => fs.statSync(other).mtimeMs - fs.statSync(one).mtimeMs)[0]

/**
 * Reads the stylesheet the dev server serves, each sheet the theme at `theme`
 * imports as Vite builds it, in the order the theme imports them, which a card
 * is painted by in place of the sheet a build writes.
 */
async function servedSheet(server: ViteDevServer, theme: string): Promise<string> {
  const client = server.environments.client
  const url    = `/@fs${theme}`
  await client.transformRequest(url)
  const sheets = [...(await client.moduleGraph.getModuleByUrl(url))!.importedModules].filter(sheet => styled(sheet.url))
  const served = await Promise.all(sheets.map(async sheet =>
    (await client.transformRequest(`${sheet.url}${sheet.url.includes('?') ? '&' : '?'}direct`))!.code))
  return served.join('\n')
}

/**
 * Answers the addresses a built site serves from files the build writes, so
 * the dev server serves each the same: the card of each visual the sandbox
 * lists and its tray copy, each drawn as the build draws it through `previews`
 * and the cache it keeps, and `replay.json`, the one the newest replay under
 * `.cache/replay/` wrote, or a 404 where no replay wrote one, as a build that
 * ran no replay answers.
 *
 * Args:
 *   previews : The previews the configuration names each page's card through.
 *   metaUrl  : Where the configuration sits.
 */
export function serving(previews: Previews, metaUrl: string): Plugin {
  const replays = cacheDir(metaUrl, 'replay')
  const theme   = path.join(siteDir(metaUrl), 'theme', 'index.ts')
  return {
    apply: 'serve',
    configureServer(server) {
      const { base } = server.config
      const answer   = async (...[request, response, next]: Parameters<Connect.NextHandleFunction>): Promise<void> => {
        const asked = decodeURIComponent(new URL(request.url ?? '/', 'http://served').pathname)
        const file  = asked.startsWith(base) ? asked.slice(base.length) : undefined
        if (file === REPLAY) {
          const found = lastReplay(replays)
          if (found === undefined) response.writeHead(404).end()
          else send(request, response, fs.readFileSync(found), 'json', {})
          return
        }
        try {
          const drawn = file === undefined ? undefined : await previews.drawnAt(file, () => servedSheet(server, theme))
          if (drawn === undefined) next()
          else send(request, response, drawn.image, drawn.type, {})
        } catch (error) {
          next(error)
        }
      }
      server.middlewares.use((request, response, next) => { void answer(request, response, next) })
    },
    name: 'tidemark-serving'
  }
}
