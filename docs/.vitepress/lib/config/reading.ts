import fs from 'node:fs'
import path from 'node:path'

import type { DefaultTheme, MarkdownRenderer } from 'vitepress'

import { TERM } from '../markdown/glossary.ts'
import * as plateSchemas from '../shared/front/plate/schemas.ts'
import { SECTIONS } from '../shared/site/registries.ts'
import * as routes from '../shared/site/routes.ts'
import { rendering } from './rendering.ts'

type Token = ReturnType<MarkdownRenderer['parse']>[number]

/**
 * One word, as a run of letters and figures, with an apostrophe or a hyphen
 * inside it.
 */
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu
/**
 * The pieces of a run of words a reader reads, meaning plain text, code, and a
 * word the glossary explains.
 */
const WORDED = new Set(['code_inline', 'text', TERM])

const counted = (pieces: readonly Token[]): number =>
  pieces.filter(piece => WORDED.has(piece.type)).flatMap(piece => piece.content.match(WORD) ?? []).length

/**
 * Whether a paragraph's run of words is nothing but the release its page reads
 * as of.
 */
const dated = (inline: Token | undefined): boolean => /^as of `[\d.]+`$/u.test(inline?.content ?? '')

/**
 * Whether a paragraph's run of words holds nothing but an image.
 */
const imaged = (inline: Token | undefined): boolean => {
  const [image, ...rest] = inline?.children ?? []
  return image?.type === 'image' && rest.length === 0
}

/**
 * One page of the site as the site's own renderer parses it, from which the
 * plate reads how long the page runs and the head its description.
 */
export class ParsedPage {
  readonly #env: { relativePath: string }
  readonly #tokens: readonly Token[]

  constructor(md: MarkdownRenderer, text: string, relativePath: string) {
    this.#env = { relativePath }
    this.#tokens = md.parse(text, this.#env)
  }

  /**
   * Reads the page `relativePath` names under `srcDir` and parses it.
   */
  static read(md: MarkdownRenderer, srcDir: string, relativePath: string): ParsedPage {
    return new ParsedPage(md, fs.readFileSync(path.join(srcDir, relativePath), 'utf8'), relativePath)
  }

  /**
   * The words of the page's first paragraph as plain text, holding no link, no
   * citation mark, and no emphasis, which leaves out a paragraph holding
   * nothing but an image or the release the page reads as of.
   *
   * Raises:
   *   Error: Where the page holds no paragraph.
   */
  get opening(): string {
    const [, , inline] =
      [...this.#opened()].find(
        ([, token, after]) => token.type === 'paragraph_open' && !dated(after) && !imaged(after)
      ) ?? []
    if (!inline) throw new Error(`${this.#env.relativePath} holds no paragraph to open on`)
    return inline
      .children!.filter(piece => WORDED.has(piece.type))
      .map(piece => piece.content)
      .join('')
  }

  /**
   * How many words the page's prose, headings, lists, and tables hold, which
   * leaves its code blocks out.
   */
  get words(): number {
    const pieces = this.#tokens.filter(one => one.type === 'inline').flatMap(one => one.children!)
    return counted(pieces)
  }

  /**
   * How many minutes the page takes to read at `reading`'s rate, never less
   * than one.
   */
  minutes(reading: plateSchemas.Reading = plateSchemas.READING): number {
    return Math.max(1, Math.ceil(this.words / reading.rate))
  }

  /**
   * Each token that opens or stands as a block at the top of the page, beside
   * its place among the page's tokens and the run of words after it.
   */
  *#opened(): Generator<[number, Token, Token | undefined]> {
    for (const [at, token] of this.#tokens.entries()) {
      if (token.level === 0 && token.nesting !== -1) yield [at, token, this.#tokens[at + 1]]
    }
  }
}

/**
 * Reads the opening paragraph of every page a section lists, under the file
 * each page is built from, through a renderer `rendering` releases after.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   srcDir  : The folder the site's pages sit in.
 */
export const sectionOpenings = (
  sidebar: DefaultTheme.SidebarMulti,
  srcDir: string
): Promise<ReadonlyMap<string, string>> =>
  rendering(
    srcDir,
    md =>
      new Map(
        SECTIONS.flatMap(({ slug }) => routes.pagesOf(sidebar, slug).map(({ link }) => routes.fileOf(link))).map(
          (file): [string, string] => [file, ParsedPage.read(md, srcDir, file).opening]
        )
      )
  )

/**
 * Reads the description of every page in a section, under the file each page is
 * built from, meaning the section's question on its overview and the page's
 * opening paragraph on every other page.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   srcDir  : The folder the site's pages sit in.
 */
export async function sectionDescriptions(
  sidebar: DefaultTheme.SidebarMulti,
  srcDir: string
): Promise<ReadonlyMap<string, string>> {
  const questions = SECTIONS.map(({ asks, slug }): [string, string] => [
    routes.fileOf(routes.sectionRoute(slug)),
    `${asks}?`
  ])
  return new Map([...questions, ...(await sectionOpenings(sidebar, srcDir))])
}
