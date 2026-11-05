import * as svg                    from '@tidemark/kit/drawing'
import type { Kit }                from '../../preview/kit.ts'
import { PREVIEW }                 from '../../preview/schemas.ts'
import { SITE_TITLE }              from '../../site/constants.ts'
import { columned, titled }        from './column.ts'
import { type Drawing, contextOf } from './kit.ts'
import { scene }                   from './scene.ts'
import type { Shown }              from './shown.ts'
import { stamp }                   from './stamp.ts'

/**
 * The card a link to one visual's own address shows, 1200 by 630 as the
 * site's cards are: the Earth at dawn over the Gulf of Maine under the
 * satellite, the visual's own drawing in the night beside it, and the column
 * naming it, struck with the stamp the site sets beneath it.
 */
export class VisualCard {
  readonly #drawing : Drawing
  readonly shown    : Shown

  constructor(shown: Shown, drawing: Drawing) {
    this.#drawing = drawing
    this.shown    = shown
  }

  /**
   * Describes what the card shows, for a reader who cannot see it.
   */
  described(): string {
    const { name, part, visual } = this.shown
    return `${name}, a visual of ${SITE_TITLE}'s ${part} drawn from ${visual.data.join(' and ')}, beside the Earth `
      + 'at dawn over the Gulf of Maine under the satellite, struck with the commit, the data, and the release it is built from'
  }

  /**
   * Draws the card as one SVG, its words drawn as the outline of their glyphs
   * and its marks painted by the rules of the site's built sheet `built`.
   *
   * Args:
   *   kit   : The faces the card's words are set in.
   *   built : The stylesheet the site's build writes.
   */
  drawn(kit: Kit, built: string): Promise<string> {
    const context = contextOf(kit)
    const column  = columned(this.shown, context)
    const { back, front } = scene(context, column)
    const body    = [...back, this.#drawing(column.box, context), front, ...titled(this.shown, column, context), ...stamp(this.shown, column, context)]
    const sheet   = context.paints.sheet(body.join(''), built)
    const { height, width } = PREVIEW
    return Promise.resolve(svg.root([0, 0, width, height], { 'aria-label': this.described(), 'role': 'img' }, [svg.el('style', {}, [sheet]), ...body]))
  }
}
