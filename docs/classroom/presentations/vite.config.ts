/**
 * Builds one talk of the package with the site's own toolchain, its root the
 * talk's folder: the site's utilities built from the talk's sheet, the sheets
 * the site writes from its declarations, and beside the build the list of
 * every file it read, which `tidemark present` holds the build to.
 */
import { globSync } from 'node:fs'
import path         from 'node:path'

import { type Plugin, defineConfig } from 'vite'

import { layered, stylesheets } from '../../.vitepress/lib/config/stylesheets.ts'
import { projectFacts }         from '../../.vitepress/lib/shared/site/manifest.ts'
import * as paths               from '../../.vitepress/lib/shared/site/paths.ts'

/**
 * The sheet a talk's utilities are built from, which builds on the site's.
 */
const ENTRY = 'classroom/presentations/stage/stage.css'
/**
 * The list of every file a build read, beside the build.
 */
const READ = 'read.json'
/**
 * Every sheet a build can inline through `@import`, by its path from the
 * repository's root: the package's own and those of the site's theme and
 * library, which Tailwind reads without listing them among the build's
 * modules.
 */
const SHEETS = 'docs/{classroom/presentations,.vitepress/theme,.vitepress/lib}/**/*.css'

/**
 * Writes `READ` beside the build, each module the build read from the
 * repository and each sheet `SHEETS` names, by its path from the repository's
 * root, this configuration among them, so a build is out of date once any of
 * them changes.
 */
function listed(root: string): Plugin {
  return {
    name: 'tidemark-talk-read',

    generateBundle() {
      const modules = [...this.getModuleIds(), import.meta.filename]
        .map(id => id.split('?', 1)[0]!)
        .filter(id => path.isAbsolute(id) && id.startsWith(root))
        .map(id => path.relative(root, id))
      const files = [...modules, ...globSync(SHEETS, { cwd: root })]
      this.emitFile({ fileName: READ, source: JSON.stringify([...new Set(files)].toSorted()), type: 'asset' })
    }
  }
}

const { host, repository } = projectFacts(import.meta.url)

export default defineConfig({
  base     : './',
  build    : { emptyOutDir: true, reportCompressedSize: false },
  cacheDir : paths.cacheDir(import.meta.url, 'vite'),
  plugins  : [...layered(ENTRY), stylesheets(), listed(paths.repoRoot(import.meta.url))],
  preview  : { host: '127.0.0.1' },

  // The facts a slide names that the package's manifest declares: the site's host and the repository's path.
  define: {
    'import.meta.env.TIDEMARK_HOST'       : JSON.stringify(host),
    'import.meta.env.TIDEMARK_REPOSITORY' : JSON.stringify(new URL(repository).pathname.slice(1))
  }
})
