import type { MarkdownOptions, MarkdownRenderer }      from 'vitepress'
import { createMarkdownRenderer, disposeMdItInstance } from 'vitepress'

/**
 * Reads through a renderer built for the one call and releases it once the
 * read settles, since highlighting finishes after the render that asks for it.
 * VitePress keeps one renderer per process and hands the first one built to
 * every later caller, so the site would otherwise render every page without
 * the rules it adds.
 *
 * Args:
 *   srcDir  : The folder the site's pages sit in.
 *   read    : What to take from the renderer while it stands.
 *   options : What the renderer is built with, such as the rules the site adds
 *     to it.
 */
export async function rendering<T>(
  srcDir   : string,
  read     : (md: MarkdownRenderer) => T | Promise<T>,
  options? : MarkdownOptions
): Promise<T> {
  const md = await createMarkdownRenderer(srcDir, options)
  try {
    return await read(md)
  } finally {
    disposeMdItInstance()
  }
}
