import { Miniature }         from '../../lib/shared/front/plate/miniature.ts'
import type { SectionPlate } from '../../lib/shared/front/plate/schemas.ts'
import { SECTIONS }          from '../../lib/shared/site/registries.ts'
import { platedOf }          from '../../theme/components/front/reading-order/opened.ts'

/**
 * Every section's plate as the site serves it, under the section's place in the
 * reading order, loaded through the same modules the page loads them by.
 */
export const PLATED: ReadonlyMap<number, SectionPlate> = new Map(await Promise.all(SECTIONS.map(
  async ({ slug }, index) => [index, await platedOf(slug)] as const)))

/**
 * The miniature of the page holding the drawing of the section at `index`.
 */
export const mapOf = (index: number): Miniature => Miniature.of(PLATED.get(index)!.held.blocks)

/**
 * The plates of the sections at `indices`, as a page holds them once a reader
 * has reached those sections.
 */
export const platesOf = (...indices: readonly number[]): Map<number, SectionPlate> =>
  new Map(indices.map(index => [index, PLATED.get(index)!]))
