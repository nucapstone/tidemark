import fs from 'node:fs'

import budgets from './.size-limit.json' with { type: 'json' }

import type { Loads, Weighed } from '../lib/config/weighing.ts'

/**
 * The most each visual's data may weigh in the chunk holding it, gzipped.
 */
const BUDGET = '100 kB'
/**
 * The most the entry every page loads may weigh.
 */
const ENTRY = '180 kB'
/**
 * The files a reader's first load runs, as the client's build writes them
 * beside the site.
 */
const LOADS = JSON.parse(fs.readFileSync(new URL('../dist/loads.json', import.meta.url), 'utf8')) as Loads
/**
 * The most any one page's first load may weigh.
 */
const PAGE = '335 kB'
/**
 * The files each visual stands in, as the client's build writes them beside
 * the site.
 */
const WEIGHED = JSON.parse(fs.readFileSync(new URL('../dist/visuals.json', import.meta.url), 'utf8')) as Weighed

/**
 * Where each of `files` sits in the built site, from this folder.
 */
const built = (files: readonly string[]): string[] => files.map(file => `../dist/${file}`)

/**
 * The budgets the built site is held to, its theme and its CSS as
 * `.size-limit.json` sets them, the entry every page loads, and each page's
 * first load, then the data each visual reads, held gzipped in the chunks
 * holding it.
 */
export default [
  ...budgets,
  { limit: ENTRY, name: 'The entry every page loads', path: built(LOADS.entry) },
  ...Object.entries(LOADS.pages).map(([page, files]) => ({ limit: PAGE, name: `The first load of ${page}`, path: built(files) })),
  ...Object.entries(WEIGHED)
    .filter(([, weighed]) => weighed.data.length > 0)
    .map(([key, weighed]) => ({
      gzip  : true,
      limit : BUDGET,
      name  : `The data ${key} reads`,
      path  : built(weighed.data)
    }))
]
