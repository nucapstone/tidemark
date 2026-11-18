import path from 'node:path'

import { defineLoader } from 'vitepress'

import { type Suite, recorded } from '../../../lib/shared/reproduce/suite.ts'
import { publicDir }            from '../../../lib/shared/site/paths.ts'

/**
 * The results the Run the Suite step draws, which VitePress builds from the
 * loader.
 */
export declare const data: Suite

export default defineLoader({
  load  : recorded,
  watch : [path.join(publicDir(import.meta.url), 'suite.json')]
})
