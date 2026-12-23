/**
 * Builds one talk of the package with the site's own toolchain, its root the
 * talk's folder: the site's utilities built from the talk's sheet, the sheets
 * the site writes from its declarations, and beside the build the list of
 * every file it read, which `tidemark present` holds the build to, and the
 * beats of each slide, which `tidemark present --slide` opens the talk at.
 */
import { globSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { type Plugin, defineConfig, runnerImport } from 'vite'

import { components, layered, stylesheets } from '../../../.vitepress/lib/config/plugins.ts'
import { projectFacts } from '../../../.vitepress/lib/shared/site/manifest.ts'
import * as paths from '../../../.vitepress/lib/shared/site/paths.ts'
import type { Talk } from '../deck/talk.ts'

/**
 * The sheet a talk's utilities are built from, which builds on the site's.
 */
const ENTRIES = ['classroom/presentations/styles/stage/stage.css', 'classroom/presentations/styles/2.0/stage/stage.css']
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
const SHEETS = 'docs/{classroom/presentations,.vitepress/theme,.vitepress/lib,kit}/**/*.css'
/**
 * The beats of each slide by name, in order, beside the build.
 */
const SLIDES = 'slides.json'
/**
 * A file a sheet takes utilities from through an `@source` line, which
 * Tailwind scans for the classes it builds.
 */
const SOURCED = /@source\s+'([^']+)'/gu
/**
 * The module of a talk's folder exporting, as `TALK`, the talk the step-through
 * plays.
 */
const TALK = 'talk/talk.ts'

/**
 * Every sheet `SHEETS` names and every file one of them takes utilities from
 * through `@source`, each by its path from `root`, where a folder a sheet
 * names is the build's own and its modules list it.
 */
function sheetsUnder(root: string): string[] {
  const sheets = globSync(SHEETS, { cwd: root })
  const sourced = sheets.flatMap(sheet =>
    [...readFileSync(path.join(root, sheet), 'utf8').matchAll(SOURCED)]
      .map(([, source]) => path.join(path.dirname(sheet), source!))
      .filter(file => path.extname(file))
  )
  return [...sheets, ...sourced]
}

/**
 * Writes `READ` beside the build, each module the build read from the
 * repository and each file `sheetsUnder` names, by its path from the
 * repository's root, this configuration among them, so a build is out of date
 * once any of them changes.
 */
function listed(root: string): Plugin {
  return {
    name: 'tidemark-talk-read',

    generateBundle() {
      const modules = [...this.getModuleIds(), import.meta.filename]
        .map(id => id.split('?', 1)[0]!)
        .filter(id => path.isAbsolute(id) && id.startsWith(root))
        .map(id => path.relative(root, id))
      // A worker is bundled apart, so the modules above leave its entry out.
      const workers = globSync('docs/classroom/presentations/**/*.worker.ts', { cwd: root })
      const files = [...modules, ...workers, ...sheetsUnder(root)]
      this.emitFile({ fileName: READ, source: JSON.stringify([...new Set(files)].toSorted()), type: 'asset' })
    }
  }
}

/**
 * Writes `SLIDES` beside the build, read off the talk the build's root exports
 * through `TALK`, which Vite's module runner evaluates under the build's own
 * definitions.
 */
function outlined(): Plugin {
  return {
    name: 'tidemark-talk-slides',

    async generateBundle() {
      const { define, root } = this.environment.config
      const talk = path.join(root, TALK)
      const { module } = await runnerImport<{ TALK: Talk }>(talk, { define, logLevel: 'silent', root })
      const beats = module.TALK.slides.map(({ slide }) => slide.beats)
      this.emitFile({ fileName: SLIDES, source: JSON.stringify(beats), type: 'asset' })
    }
  }
}

const { host, repository } = projectFacts(import.meta.url)

export default defineConfig({
  base: './',
  build: { emptyOutDir: true, reportCompressedSize: false },
  cacheDir: paths.cacheDir(import.meta.url, 'vite'),
  plugins: [...layered(ENTRIES), stylesheets(), components(), listed(paths.repoRoot(import.meta.url)), outlined()],
  preview: { host: '127.0.0.1' },

  // The facts a slide names that the package's manifest declares: the site's host and the repository's path.
  define: {
    'import.meta.env.TIDEMARK_HOST': JSON.stringify(host),
    'import.meta.env.TIDEMARK_REPOSITORY': JSON.stringify(new URL(repository).pathname.slice(1))
  }
})
