import fs   from 'node:fs'
import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { marker }                        from '../markdown/tokens.ts'
import type { Visual }                   from '../shared/sandbox/schemas.ts'
import { HERO, type Placement, SANDBOX } from '../shared/site/content-schemas.ts'
import { FRONT_PAGE }                    from '../shared/site/constants.ts'
import { FIGURES }                       from './figures.ts'
import { CLOSES }                        from './openings.ts'
import { PLACED }                        from './placements.ts'

type Token = ReturnType<MarkdownRenderer['parse']>[number]

/**
 * Where one visual stands on its page before the build reads its data: the
 * heading it stands under, where it stands among the page's tokens, and
 * whether it takes words in.
 */
export type Placed = Omit<Visual, 'data' | 'valued'> & { at: number }

/**
 * One page of the site as its tokens set it out, from which the visuals it
 * places are read.
 */
export class PlacedPage {
  readonly page   : string
  readonly tokens : readonly Token[]

  constructor(page: string, tokens: readonly Token[]) {
    this.page   = page
    this.tokens = tokens
  }

  /**
   * Parses the page `page` names under `srcDir` through `md`, which gives
   * each heading the id the site gives it.
   */
  static read(md: MarkdownRenderer, srcDir: string, page: string): PlacedPage {
    return new PlacedPage(page, md.parse(fs.readFileSync(path.join(srcDir, page), 'utf8'), { relativePath: page }))
  }

  /**
   * Every visual the page places, in the order it places them: the drawing
   * the front page opens on beneath its title, each placement `PLACED` names
   * but the sandbox's cabinet, which draws the others, each drawing an image
   * of it embeds that no placement draws in its place, and the drawing it
   * closes on.
   */
  get visuals(): Placed[] {
    const placements = (PLACED[this.page] ?? []).filter(placement => placement.draw !== SANDBOX)
    const resting    = new Set(placements.flatMap(placement => placement.rests ?? []))
    const drawn      = this.tokens.flatMap((token, at) => (token.children ?? [])
      .filter(child => child.type === 'image')
      .map(image => path.basename(image.attrGet('src')!, '.svg'))
      .filter(name => Object.hasOwn(FIGURES, name) && !resting.has(name))
      .map(name => this.#placed(at, name, 'drawing', false)))
    return [
      ...this.page === FRONT_PAGE ? [this.#placed(-1, HERO, 'widget', false)] : [],
      ...placements.map(placement => this.#widget(placement)),
      ...drawn,
      ...CLOSES[this.page] === undefined ? [] : [this.#placed(this.tokens.length, CLOSES[this.page]!, 'widget', false)]
    ].toSorted((one, other) => one.at - other.at)
  }

  /**
   * The visual standing at the token `at`, under the heading standing last
   * before it, other than the page's title.
   */
  #placed(at: number, key: string, kind: Visual['kind'], wraps: boolean, of?: string): Placed {
    const opens   = this.tokens.findLastIndex((token, index) => index <= at && token.type === 'heading_open'
      && token.tag !== 'h1')
    const heading = opens === -1 ? undefined : this.tokens[opens]!
    return {
      anchor  : heading?.attrGet('id') ?? undefined,
      at      : at,
      key     : key,
      kind    : kind,
      of      : of,
      page    : this.page,
      section : heading && this.tokens[opens + 1]!.content,
      wraps   : wraps
    }
  }

  /**
   * The widget a placement draws, standing at the heading it names or the
   * opening marker of the region it names.
   */
  #widget(placement: Placement): Placed {
    const at = placement.region === undefined
      ? this.tokens.findIndex((token, index) => token.type === 'heading_open'
        && this.tokens[index + 1]?.content === placement.after)
      : this.tokens.findIndex(token => token.type === 'html_block'
        && token.content === `${marker(placement.region)} -->\n`)
    return this.#placed(at, placement.draw, 'widget', placement.region !== undefined || placement.wraps === true,
      placement.of)
  }
}
