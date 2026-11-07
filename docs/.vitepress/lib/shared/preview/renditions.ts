/**
 * The forms a preview card is written in, apart from the palette the cards are
 * drawn in, so a page naming a card's address loads no color.
 */

/**
 * The size every preview card is drawn at, in pixels, 1200 by 630, the size
 * link previews read.
 */
export const CARD = { height: 630, width: 1200 } as const

/**
 * One form a card is written in, under the extension it takes beside the page
 * naming it and the media type it is served as, `width` pixels wide at the
 * card's own width to height.
 */
export interface Rendition {
  extension : string
  type      : 'image/png' | 'image/webp'
  width     : number
}

/**
 * Each form a card is written in: the card itself, which a link preview reads,
 * and the copy the sandbox's trays show, at least twice the widest a tray
 * draws a picture, 332 pixels in the one column a narrow screen leaves, on a
 * multiple of 40 so the card's 40 to 21 keeps a whole height.
 */
export const RENDITIONS = {
  card : { extension: '.png',  type: 'image/png',  width: CARD.width },
  tray : { extension: '.webp', type: 'image/webp', width: 680 }
} as const satisfies Record<string, Rendition>

/**
 * The form a card at `file` is written in, by its extension.
 *
 * Returns:
 *   The rendition, or `undefined` where no card is written under that
 *   extension.
 */
export const renditionAt = (file: string): Rendition | undefined =>
  Object.values(RENDITIONS).find(({ extension }) => file.endsWith(extension))
