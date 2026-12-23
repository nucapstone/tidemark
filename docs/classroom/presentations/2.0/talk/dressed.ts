/**
 * The type, hues, marks, and head every slide of the 2.0 talk shares.
 */
import type { Slide } from '../../beats/scene.ts'
import { BOARD_HEAD } from '../../stage/schemas.ts'

const TYPE = 'tk-board-type'

/**
 * Gives `slide` the shared type and sets its head where the talk's boards set
 * it, once however often it is asked, and hands the same slide back.
 */
export function dressed(slide: Slide): Slide {
  if (slide.cls.startsWith(`${TYPE} `)) return slide
  return Object.assign(slide, { cls: `${TYPE} ${slide.cls}`, head: BOARD_HEAD })
}
