import fs from 'node:fs'

import budgets from './.size-limit.json' with { type: 'json' }

import type { Weighed } from '../lib/config/weighing.ts'

/**
 * The most each visual's data may weigh in the chunk holding it, gzipped.
 */
const BUDGET = '100 kB'
/**
 * The files each visual stands in, as the client's build writes them beside
 * the site.
 */
const WEIGHED = JSON.parse(fs.readFileSync(new URL('../dist/visuals.json', import.meta.url), 'utf8')) as Weighed

/**
 * The budgets the built site is held to, the whole of its JavaScript and its
 * CSS as `.size-limit.json` sets them, then the data each visual reads, each
 * held gzipped in the chunks holding it.
 */
export default [
  ...budgets,
  ...Object.entries(WEIGHED)
    .filter(([, weighed]) => weighed.data.length > 0)
    .map(([key, weighed]) => ({
      gzip  : true,
      limit : BUDGET,
      name  : `The data ${key} reads`,
      path  : weighed.data.map(file => `../dist/${file}`)
    }))
]
