import fs   from 'node:fs'
import path from 'node:path'

import type { DefaultTheme, MarkdownRenderer } from 'vitepress'

import { drawingOf }     from '../markdown/embedding.ts'
import { TERM }          from '../markdown/glossary.ts'
import * as plateSchemas from '../shared/front/plate/schemas.ts'
import { SECTIONS }      from '../shared/site/registries.ts'
import * as routes       from '../shared/site/routes.ts'
import { FIGURE }        from './placements.ts'
import { rendering }     from './rendering.ts'

type Token = ReturnType<MarkdownRenderer['parse']>[number]

/**
 * The tokens a run of a page's words leaves out, meaning a citation's mark and
 * the two ends of a link, whose words stay.
 */
const DROPPED = new Set(['footnote_ref', 'link_close', 'link_open'])
/**
 * The tokens a code block stands as, fenced or indented.
 */
const FENCED = new Set(['code_block', 'fence'])
/**
 * The tag the renderer writes where the configuration places a drawing, with
 * the drawing's name.
 */
const FIGURED = new RegExp(`^<${FIGURE} name="([^"]+)"`, 'u')
/**
 * Every level of heading a page's blocks keep, as the set a token's tag is
 * looked up in.
 */
const HEADED = new Set<string>(plateSchemas.HEADING_KINDS)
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
 * The drawing a paragraph holding nothing but an image embeds, by its file's
 * name.
 */
const imaged = (inline: Token | undefined): string | undefined => {
  const [image, ...rest] = inline?.children ?? []
  return image?.type === 'image' && rest.length === 0 ? drawingOf(image) : undefined
}

/**
 * One page of the site as the site's own renderer parses it, from which the
 * plate reads how long the page runs, its first lines, and every block of it.
 */
export class ParsedPage {
  readonly #env    : { relativePath: string }
  readonly #md     : MarkdownRenderer
  readonly #text   : string
  readonly #tokens : readonly Token[]

  constructor(md: MarkdownRenderer, text: string, relativePath: string) {
    this.#env    = { relativePath }
    this.#md     = md
    this.#text   = text
    this.#tokens = md.parse(text, this.#env)
  }

  /**
   * Reads the page `relativePath` names under `srcDir` and parses it.
   */
  static read(md: MarkdownRenderer, srcDir: string, relativePath: string): ParsedPage {
    return new ParsedPage(md, fs.readFileSync(path.join(srcDir, relativePath), 'utf8'), relativePath)
  }

  /**
   * Every code block standing at the top of the page, fenced or indented, in
   * the order the page sets them, which is how a plate's `fence` counts them.
   */
  get fences(): Token[] {
    return [...this.#opened()].map(([, token]) => token).filter(token => FENCED.has(token.type))
  }

  /**
   * The words of the page's first paragraph as plain text, holding no link, no
   * citation mark, and no emphasis, which leaves out a paragraph holding
   * nothing but an image.
   *
   * Raises:
   *   Error: Where the page holds no paragraph.
   */
  get opening(): string {
    const [, , inline] = [...this.#opened()].find(([, token, after]) =>
      token.type === 'paragraph_open' && !imaged(after)) ?? []
    if (!inline) throw new Error(`${this.#env.relativePath} holds no paragraph to open on`)
    return inline.children!.filter(piece => WORDED.has(piece.type)).map(piece => piece.content).join('')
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
   * Every block of the page, in the order the page sets them, as the plate's
   * locator draws it, with the block holding `plated`'s drawing lit.
   *
   * Args:
   *   plated  : Where the plate's drawing stands on this page.
   *   reading : The words one line of a paragraph or a list holds, as its
   *     `line`.
   *
   * Raises:
   *   Error: Where the page holds no block standing where `plated` names.
   */
  blocks(
    plated  : plateSchemas.Plated,
    reading : plateSchemas.Reading = plateSchemas.READING
  ): plateSchemas.Block[] {
    const blocks: plateSchemas.Block[] = []
    const fence                        = 'fence' in plated ? this.fences[plated.fence] : undefined
    let record                         = ''
    for (const [at, token, inline] of this.#opened()) {
      const block = this.#blockOf(token, inline, at, reading)
      if (!block) continue
      const lit = 'figure' in plated ? (imaged(inline) ?? token.content.match(FIGURED)?.[1]) === plated.figure
                : 'fence' in plated ? token === fence
                : block.kind === 'table' && record === plated.record
      if (block.kind === 'table') record = ''
      if ('anchor' in block) record = inline!.content.replaceAll('`', '')
      blocks.push(lit ? { ...block, lit } : block)
    }
    if (!blocks.some(block => block.lit)) {
      throw new Error(`${this.#env.relativePath} holds no block where ${JSON.stringify(plated)} stands`)
    }
    return blocks
  }

  /**
   * The code block at `index` among the page's `fences`, as the page writes it.
   *
   * Raises:
   *   Error: Where the page holds no code block at `index`.
   */
  fenced(index: number): string {
    const map = this.fences[index]?.map
    if (!map) throw new Error(`${this.#env.relativePath} carries no fenced block at ${index}`)
    return this.#text.split('\n').slice(...map).join('\n')
  }

  /**
   * The page's paragraphs from its top and the headings between them, each
   * heading as a line of small capitals, until they hold `reading`'s budget of
   * words, as HTML holding no link and no citation mark of its own.
   */
  lines(reading: plateSchemas.Reading = plateSchemas.READING): string {
    const lines: string[] = []
    let words             = 0
    for (const [, token, inline] of this.#opened()) {
      if (words >= reading.budget) break
      if (token.type === 'heading_open' && HEADED.has(token.tag) && token.tag !== 'h1') {
        lines.push(`<p class="tm-caps">${this.#rendered(inline!)}</p>`)
      } else if (token.type === 'paragraph_open' && !imaged(inline)) {
        lines.push(`<p>${this.#rendered(inline!)}</p>`)
        words += counted(inline!.children!)
      }
    }
    return lines.join('')
  }

  /**
   * How many minutes the page takes to read at `reading`'s rate, never less
   * than one.
   */
  minutes(reading: plateSchemas.Reading = plateSchemas.READING): number {
    return Math.max(1, Math.ceil(this.words / reading.rate))
  }

  /**
   * The block a token opens, or nothing where the token opens none the locator
   * draws.
   */
  #blockOf(
    token   : Token,
    inline  : Token | undefined,
    at      : number,
    reading : plateSchemas.Reading
  ): plateSchemas.Block | undefined {
    if (FENCED.has(token.type)) return { kind: 'fence', size: token.content.split('\n').length - 1 }
    const within = (closes: string): Token[] => this.#tokens.slice(at + 1, this.#tokens.findIndex(
      (one, index) => index > at && one.level === 0 && one.type === closes))
    switch (token.type) {
      case 'heading_open':
        if (!HEADED.has(token.tag)) return undefined
        return {
          anchor : token.attrGet('id')!,
          kind   : token.tag as plateSchemas.HeadingKind,
          size   : 1,
          text   : this.#rendered(inline!)
        }
      case 'paragraph_open':
        return imaged(inline)
          ? { kind: 'figure', size: 1 }
          : { kind: 'paragraph', size: Math.ceil(counted(inline!.children!) / reading.line) }
      case 'bullet_list_open':
      case 'ordered_list_open': {
        const pieces = within(token.type.replace('open', 'close')).flatMap(one => one.children ?? [])
        return { kind: 'list', size: Math.ceil(counted(pieces) / reading.line) }
      }
      case 'table_open':
        return { kind: 'table', size: within('table_close').filter(one => one.type === 'tr_open').length }
      case 'html_block':
        return FIGURED.test(token.content) ? { kind: 'figure', size: 1 } : undefined
      default:
        return undefined
    }
  }

  /**
   * Each token that opens or stands as a block at the top of the page, beside
   * its place among the page's tokens and the run of words after it.
   */
  * #opened(): Generator<[number, Token, Token | undefined]> {
    for (const [at, token] of this.#tokens.entries()) {
      if (token.level === 0 && token.nesting !== -1) yield [at, token, this.#tokens[at + 1]]
    }
  }

  /**
   * A run of the page's words as HTML, as the site renders it, but with no
   * link, no citation mark, no word the glossary would explain set apart, and
   * no mark a heading's anchor adds.
   */
  #rendered(inline: Token): string {
    const kept = inline.children!.filter(piece => !DROPPED.has(piece.type) && !piece.meta?.isPermalinkSymbol)
    for (const piece of kept) if (piece.type === TERM) piece.type = 'text'
    return this.#md.renderer.renderInline(kept, this.#md.options, this.#env).trim()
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
  sidebar : DefaultTheme.SidebarMulti,
  srcDir  : string
): Promise<ReadonlyMap<string, string>> => rendering(srcDir, md => new Map(SECTIONS
  .flatMap(({ slug }) => routes.pagesOf(sidebar, slug).map(({ link }) => routes.fileOf(link)))
  .map((file): [string, string] => [file, ParsedPage.read(md, srcDir, file).opening])))
