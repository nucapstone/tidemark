import type { MarkdownRenderer } from 'vitepress'

import { FIGURE, PLACED }    from '../config/placements.ts'
import type { Placement }    from '../shared/site/content-schemas.ts'
import { CAPTION }           from './citing.ts'
import { drawingOf }         from './embedding.ts'
import { type Core, marker } from './tokens.ts'

type Tokens = Core['tokens']

/**
 * Where a section's own words end, which is at the next heading or at the
 * studies a page cites, since those follow every section.
 */
const ENDS = new Set(['footnote_block_open', 'heading_open'])

/**
 * The file a page is built from, relative to the pages folder, which for a page
 * VitePress builds from a dynamic route is the route's own file beside it, the
 * one its environment names as the real path.
 */
function builtFrom(env: { path?: string, realPath?: string, relativePath?: string } | undefined): string {
  const { relativePath = '', path = relativePath, realPath = path } = env ?? {}
  return relativePath.replace(/[^/]*$/u, realPath.split('/').at(-1)!)
}

const closes = (tokens: Tokens, opens: number): number => {
  const next = tokens.findIndex((token, index) => index > opens && ENDS.has(token.type))
  return next === -1 ? tokens.length : next
}

/**
 * Where the code block opening on `fence` ends among the tokens from `opens`
 * to `ends`, past the list that follows it, which a page writes to annotate
 * its lines.
 */
function fenced(tokens: Tokens, opens: number, ends: number, fence: string): number {
  const at = tokens.findIndex((token, index) =>
    index > opens && index < ends && token.type === 'fence' && token.content.startsWith(fence))
  if (at === -1) throw new Error(`no code block opening on ${fence} to place a drawing after`)
  const list = tokens[at + 1]
  if (!list?.type.endsWith('list_open')) return at + 1
  return tokens.findIndex((token, index) =>
    index > at && token.type === list.type.replace('open', 'close') && token.level === list.level) + 1
}

function place(state: Core, placement: Placement): void {
  const tag = (content: string): Tokens[number] =>
    Object.assign(new state.Token('html_block', '', 0), { content })
  const resting = placement.rests === undefined ? -1 : restingAt(state.tokens, placement.rests)
  if (resting !== -1) state.tokens.splice(resting, 3)
  const caption = resting === -1 ? [] : captionOf(state.tokens, placement.rests!)
  const { ends, from, wraps } = spanOf(state.tokens, placement, resting)
  const named = placement.of === undefined ? '' : ` of="${placement.of}"`
  if (!wraps) {
    state.tokens.splice(ends, 0, tag(`<${FIGURE} name="${placement.draw}"${named} />\n`), ...caption)
    return
  }
  state.tokens.splice(ends, 0, tag(`</${FIGURE}>\n`), ...caption)
  state.tokens.splice(from, 0, tag(`<${FIGURE} name="${placement.draw}"${named}>\n`))
}

/**
 * Takes out of `tokens` the caption `docs:render` writes beneath the frame
 * named `drawing`, from its opening marker through its closing one, so it
 * follows the drawing that stands in for the frame, or nothing where the page
 * carries no caption for it.
 */
function captionOf(tokens: Tokens, drawing: string): Tokens {
  const at = (closing: boolean): number => tokens.findIndex(token =>
    token.type === 'html_block' && token.content === `${marker(`${CAPTION}${drawing}`, closing)} -->\n`)
  const [start, end] = [at(false), at(true)]
  return start === -1 ? [] : tokens.splice(start, end - start + 1)
}

/**
 * Where the paragraph holding nothing but an image of `drawing` opens among
 * `tokens`, or -1 where the page embeds no such image.
 */
const restingAt = (tokens: Tokens, drawing: string): number => tokens.findIndex((token, at) =>
  token.type === 'paragraph_open' && tokens[at + 1]?.children?.length === 1
  && tokens[at + 1]!.children![0]!.type === 'image' && drawingOf(tokens[at + 1]!.children![0]!) === drawing)

/**
 * Where a placement's drawing goes among `tokens`, as the first token it takes
 * in and the token it ends before, and whether it wraps what lies between or
 * stands at the end. A section runs from its heading to the next, and a region
 * between its two markers, which it always wraps. A drawing that stands after
 * a code block of its section stands past that block's list, and one opening
 * on a frame the section embedded stands where that frame stood, at `resting`.
 */
function spanOf(
  tokens                                                         : Tokens,
  { after, draw, fence, opens: opening, region, wraps = false } : Placement,
  resting                                                        : number
): { ends: number, from: number, wraps: boolean } {
  if (region !== undefined) {
    const at = (closing: boolean): number =>
      tokens.findIndex(token => token.type === 'html_block' && token.content === `${marker(region, closing)} -->\n`)
    const [opens, ends] = [at(false), at(true)]
    if (opens === -1 || ends === -1) {
      throw new Error(`no region named ${region} to place the ${draw} drawing over`)
    }
    return { ends, from: opens + 1, wraps: true }
  }
  const heading = tokens.findIndex((token, index) =>
    token.type === 'heading_open' && tokens[index + 1]?.content.trim() === after)
  if (heading === -1) throw new Error(`no section named ${after} to place the ${draw} drawing in`)
  if (opening) return { ends: heading + 3, from: heading + 3, wraps: false }
  const ends = closes(tokens, heading)
  if (fence !== undefined) return { ends: fenced(tokens, heading, ends, fence), from: heading + 3, wraps }
  return { ends: resting > heading && resting <= ends ? resting : ends, from: heading + 3, wraps }
}

/**
 * Puts each page's drawings inside the sections the prose for them sits in, so
 * a reader meets each having just read what it is for rather than before. A
 * drawing that wraps its section's words takes them in as its own, which is
 * how it sets them beside itself, and a drawing over a region takes the
 * region's table in the same way. Where the page also embeds the frame a
 * drawing opens on, the drawing draws that frame, so the image's paragraph is
 * dropped, and a drawing in a section stands where the frame stood. The page
 * itself carries no tag, which is what keeps it plain Markdown wherever it is
 * read.
 *
 * Args:
 *   md     : The renderer VitePress builds for the site.
 *   placed : Each page's drawings, under the page.
 *
 * Raises:
 *   Error: Where a page names a section or a region it no longer has, since a
 *     drawing with nowhere to go would otherwise vanish without a word.
 */
export function placeFigures(md: MarkdownRenderer, placed = PLACED): void {
  md.core.ruler.push('tidemark-figures', state => {
    for (const placement of placed[builtFrom(state.env)] ?? []) place(state, placement)
    return true
  })
}
