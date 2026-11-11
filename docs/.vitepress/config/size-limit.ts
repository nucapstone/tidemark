import fs from 'node:fs'

import type { Loads, Weighed } from '../lib/config/weighing.ts'

/**
 * The most each visual's data may weigh in the chunk holding it, gzipped.
 */
const BUDGET = '100 kB'
/**
 * The visuals whose data may weigh past `BUDGET`, the pass's gauge picker
 * gathering the gauges by the passes the shipped schedule finds covering
 * each.
 */
const BUDGETS: Readonly<Record<string, string>> = { pass: '151 kB' }
/**
 * The kilobytes each limit on what a reader loads sits above what the build
 * weighs, brotlied.
 */
const HEADROOM = 3
/**
 * The files a reader's first load runs, as the client's build writes them
 * beside the site.
 */
const LOADS = JSON.parse(fs.readFileSync(new URL('../dist/loads.json', import.meta.url), 'utf8')) as Loads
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
 * The limit on files the build weighs at `weighs` kilobytes brotlied, that
 * reading and `HEADROOM`, rounded up to a whole kilobyte.
 */
const above = (weighs: number): string => `${Math.ceil(weighs + HEADROOM)} kB`

/**
 * The budgets the built site is held to, its theme, its CSS, the sheet KaTeX
 * ships, which only a page setting a formula loads, the entry every page
 * loads, and each page's first load, each `HEADROOM` above what the build
 * weighs, the heaviest page setting the limit every page shares, then the data
 * each visual reads, held gzipped in the chunks holding it.
 */
export default [
  { limit: above(35.89), name: 'Theme', path: built(['assets/chunks/theme.*.js']) },
  { limit: above(46.26), name: 'CSS', path: built(['assets/style.*.css']) },
  { limit: above(2.94), name: 'KaTeX’s sheet', path: built(['assets/katex/*.css']) },
  { limit: above(97.07), name: 'The entry every page loads', path: built(LOADS.entry) },
  ...Object.entries(LOADS.pages).map(([page, files]) => ({ limit: above(296.69), name: `The first load of ${page}`, path: built(files) })),
  ...Object.entries(WEIGHED)
    .filter(([, weighed]) => weighed.data.length > 0)
    .map(([key, weighed]) => ({
      gzip  : true,
      limit : BUDGETS[key] ?? BUDGET,
      name  : `The data ${key} reads`,
      path  : built(weighed.data)
    }))
]
