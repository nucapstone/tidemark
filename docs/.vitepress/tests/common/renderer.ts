import { type MarkdownRenderer, createMarkdownRenderer, disposeMdItInstance } from 'vitepress'

import { docsDir } from '../../lib/shared/paths.ts'

/**
 * The renderer the site builds, carrying only the rules a test names. VitePress
 * keeps one renderer per process and hands it to every later caller, so the
 * one left by an earlier file is released before this one is built.
 */
export async function renderer(
  ...rules : readonly ((md: MarkdownRenderer) => void)[]
): Promise<MarkdownRenderer> {
  disposeMdItInstance()
  const md = await createMarkdownRenderer(docsDir(import.meta.url))
  for (const rule of rules) rule(md)

  return md
}
