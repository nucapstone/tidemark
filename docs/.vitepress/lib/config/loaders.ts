import { type Plugin, loadConfigFromFile } from 'vite'
import type { LoaderModule }               from 'vitepress'

/**
 * Matches the id of every VitePress data loader the site holds by its
 * `.data.ts` suffix.
 */
export const LOADERS = /\.data\.ts$/u

/**
 * Serves each VitePress data loader as a site build with none of the files it
 * watches serves it, its `data` export holding what `load` returns for no
 * file. VitePress' own plugin runs only inside the site's build.
 */
export const unrecorded = (): Plugin => ({
  name: 'tidemark-unrecorded',

  load: {
    filter: { id: LOADERS },

    async handler(id) {
      const { config } = (await loadConfigFromFile({ command: 'serve', mode: 'test' }, id))!
      return `export const data = ${JSON.stringify(await (config as LoaderModule).load([]))}`
    }
  }
})
