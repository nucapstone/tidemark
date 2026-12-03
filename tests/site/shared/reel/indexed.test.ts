import { describe, expect, it } from 'vitest'

import { Indexed } from '../../../../docs/.vitepress/lib/shared/reel/indexed.ts'

/**
 * The raw pixels of a row of `count` grays from `start` on, each `step` past
 * the one before it.
 */
const grays = (start: number, count: number, step = 1): Buffer =>
  Buffer.from(Array.from({ length: count }, (_, at) => Array.from({ length: 3 }, () => start + at * step)).flat())

describe('indexing a frame', () => {
  it.each([
    ['where the colors it changes fit a palette beside the index 0', grays(0, 255), grays(255, 255, -1), true],
    ['never once the colors it changes fill a palette', grays(0, 256), grays(255, 256, -1), false],
    ['never with no frame before it', undefined, grays(0, 256), false]
  ])('stands transparent %s', (_, before, pixels, transparent) => {
    expect(Indexed.of(pixels, before).transparent).toBe(transparent)
  })

  it('refuses a frame showing more colors than a palette holds', () => {
    const pixels = Buffer.from(Array.from({ length: 257 }, (_, at) => [at % 256, at >> 8, 0]).flat())
    expect(() => Indexed.of(pixels)).toThrow('a frame of the reel shows more colors than a palette’s 256')
  })

  it.each([[1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [256, 8]])('takes %i colors in %i bits', (colors, depth) => {
    expect(Indexed.of(grays(0, colors)).depth).toBe(depth)
  })

  it('gives the index 0 to each pixel standing as the frame before showed it', () => {
    const frame = Indexed.of(Buffer.from([0, 0, 0, 7, 7, 7, 2, 2, 2]), Buffer.from([0, 0, 0, 1, 1, 1, 2, 2, 2]))
    expect([[...frame.index], frame.palette]).toStrictEqual([[0, 1, 0], [[0, 0, 0], [7, 7, 7]]])
  })
})
