import type { MarkdownOptions } from 'vitepress'

import { markdownRules } from './rules.ts'
import { untimed }       from './untimed.ts'

/**
 * What VitePress builds the site's renderer with, meaning the rules the site
 * adds and the highlighting of every code block through `untimed`.
 */
export const SITE_MARKDOWN: MarkdownOptions = { codeTransformers: [untimed], config: markdownRules }
