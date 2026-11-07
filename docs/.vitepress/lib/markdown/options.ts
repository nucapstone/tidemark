import type { DefaultTheme, MarkdownOptions } from 'vitepress'

import { indexed }       from './placing.ts'
import { markdownRules } from './rules.ts'
import { untimed }       from './untimed.ts'

/**
 * What VitePress builds the site's renderer with, meaning the rules the site
 * adds and the highlighting of every code block through `untimed`.
 */
export const SITE_MARKDOWN: MarkdownOptions = { codeTransformers: [untimed], config: markdownRules }

/**
 * The site's search, which indexes each page as `indexed` renders it, every
 * region a page defers kept in.
 */
export const SITE_SEARCH: DefaultTheme.Config['search'] = { options: { _render: indexed }, provider: 'local' }
