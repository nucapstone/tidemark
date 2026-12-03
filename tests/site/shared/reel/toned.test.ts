import sharp                    from 'sharp'
import { describe, expect, it } from 'vitest'

import { Toned }  from '../../../../docs/.vitepress/lib/shared/reel/toned.ts'
import { timing } from '../../common/reel/gif.ts'

/**
 * A sheet of one-row frames, each pixel the gray `frames` gives it.
 */
const sheetOf = (...frames: readonly (readonly number[])[]): Toned =>
  new Toned(Buffer.from(frames.flat().flatMap(gray => [gray, gray, gray])), frames[0]!.length, 1)

/**
 * The gray each pixel of `toned` stands at, frame by frame.
 */
const graysOf = ({ frame, frames, pixels }: Toned): number[][] =>
  Array.from({ length: frames }, (_, at) =>
    [...pixels.subarray(at * frame, (at + 1) * frame)].filter((_gray, channel) => channel % 3 === 0))

/**
 * The hex of the color `pixels` hold at their pixel `at`.
 */
const colorOf = (pixels: Buffer, at: number): string => pixels.subarray(at * 3, at * 3 + 3).toString('hex')

/**
 * Every color `toned` holds, as a hex.
 */
const colorsOf = ({ pixels }: Toned): Set<string> =>
  new Set(Array.from({ length: pixels.length / 3 }, (_, at) => colorOf(pixels, at)))

/**
 * A PNG holding the colors `row` gives, as red, green, and blue, in rows `width`
 * across.
 */
const pngOf = (row: readonly (readonly [number, number, number])[], width = row.length): Promise<Buffer> =>
  sharp(Buffer.from(row.flat()), { raw: { channels: 3, height: row.length / width, width: width } })
    .png()
    .toBuffer()

/**
 * A row of `length` colors, every one apart from the rest, from `start` on.
 */
const rampOf = (start: number, length: number): (readonly [number, number, number])[] =>
  Array.from({ length }, (_, at) => [(start + at) % 256, (start + at * 3) % 256, (start + at * 7) % 256])

/**
 * How many pixels of `colors`, in rows `width` across, differ from the pixel
 * before them in their row.
 */
const stepsOf = (colors: readonly string[], width: number): number =>
  colors.filter((color, at) => at % width > 0 && color !== colors[at - 1]).length

/**
 * The gray each pixel of the GIF `gif` shows, frame by frame, from a sheet of
 * `width` pixels a frame.
 */
const shownBy = async (gif: Buffer, width: number): Promise<number[][]> => {
  const pixels = await sharp(gif, { animated: true })
    .removeAlpha()
    .raw()
    .toBuffer()
  return graysOf(new Toned(pixels, width, 1))
}

describe('setting frames in one palette', () => {
  const WIDE = rampOf(0, 400)

  it('stands the frames one beneath another as raw pixels', async () => {
    const toned = await Toned.of(await Promise.all([pngOf(rampOf(0, 6)), pngOf(rampOf(9, 6))]))
    expect([toned.width, toned.down, toned.frames, toned.frame]).toStrictEqual([6, 1, 2, 18])
  })

  it('leaves a sheet of more colors than a palette holds to the palette’s worth', async () => {
    const toned = await Toned.of(await Promise.all([pngOf(WIDE), pngOf(rampOf(100, 400))]))
    expect(colorsOf(toned).size).toBeLessThanOrEqual(256)
  })

  it('gives one drawn color one color in every frame, wherever it stands', async () => {
    const { frame, pixels } = await Toned.of(await Promise.all([pngOf(WIDE), pngOf(WIDE.toReversed())]))
    const crossed           = WIDE.map((_, at) =>
      [colorOf(pixels, at), colorOf(pixels, frame / 3 + WIDE.length - 1 - at)])
    expect(crossed.filter(([one, other]) => one !== other)).toStrictEqual([])
  })

  it('sets a two-way ramp past a palette’s worth of colors in flat patches, with no stipple', async () => {
    const ramp              = Array.from({ length: 128 ** 2 }, (_, at) =>
      [at % 128 * 2, Math.floor(at / 128) * 2, 40] as const)
    const { pixels, width } = await Toned.of(await Promise.all([pngOf(ramp, 128), pngOf(ramp, 128)]))
    const colors            = ramp.map((_, at) => colorOf(pixels, at))
    expect(stepsOf(colors, width) / colors.length).toBeLessThan(0.15)
  })

  it('keeps the colors of a sheet a palette holds as they were drawn', async () => {
    const row   = rampOf(40, 8)
    const toned = await Toned.of(await Promise.all([pngOf(row), pngOf(row)]))
    expect(toned.pixels.toString('hex')).toBe(Buffer.from([...row, ...row].flat()).toString('hex'))
  })
})

describe('holding slow tones', () => {
  it.each([
    ['holds a pixel moving within the distance and takes one moving past it', 9, 5,
      [[10, 10], [12, 40]], [[10, 10], [10, 40]]],
    ['takes every pixel on every frame refreshed', 1, 99, [[10], [12], [14]], [[10], [12], [14]]],
    ['takes every pixel as drawn on each refresh', 2, 99,
      [[10], [12], [14], [16], [18]], [[10], [10], [14], [14], [18]]],
    ['measures each move from the color shown, so a slow fade never drifts past the distance', 9, 9,
      [[10], [13], [16], [19]], [[10], [10], [16], [16]]]
  ] as const)('%s', (_, every, within, frames, shown) => {
    expect(graysOf(sheetOf(...frames).held(every, within))).toStrictEqual(shown)
  })

  it('holds a pixel moving exactly the distance', () => {
    const { pixels } = new Toned(Buffer.from([0, 0, 0, 12, 0, 0]), 1, 1).held(9, 12)
    expect([...pixels]).toStrictEqual([0, 0, 0, 0, 0, 0])
  })

  it('leaves the sheet it reads as drawn', () => {
    const toned = sheetOf([10], [12])
    toned.held(9, 9)
    expect(graysOf(toned)).toStrictEqual([[10], [12]])
  })
})

describe('encoding a sheet', () => {
  const RAMP    = Array.from({ length: 256 }, (_, at) => at)
  const FLIPPED = RAMP.map(gray => 255 - gray)

  it('shows every pixel as the sheet holds it, however little it moved', async () => {
    const frames = [[50, 50, 200], [51, 50, 200], [51, 49, 200]]
    expect(await shownBy(sheetOf(...frames).gif(40), 3)).toStrictEqual(frames)
  })

  it('loops for good, showing each frame for the delay it is given', async () => {
    const gif = sheetOf([50, 90], [90, 50], [50, 90]).gif(60)
    expect(await timing(gif)).toStrictEqual({ delay: [60, 60, 60], loop: 0 })
  })

  it('lengthens a frame’s showing by each frame drawn the same after it', async () => {
    const frames = [[50, 90], [50, 90], [50, 90], [90, 50], [50, 90], [50, 90]]
    const gif    = sheetOf(...frames).gif(20)
    expect([await timing(gif), await shownBy(gif, 2)]).toStrictEqual([
      { delay: [60, 20, 40], loop: 0 }, [[50, 90], [90, 50], [50, 90]]
    ])
  })

  it.each([
    ['every one of a palette’s colors changing at once', FLIPPED],
    ['a palette’s colors with one standing still', FLIPPED.with(0, 0)]
  ])('shows a frame of %s as the sheet holds it', async (_, second) => {
    expect(await shownBy(sheetOf(RAMP, second).gif(20), 256)).toStrictEqual([RAMP, second])
  })

  it('writes a one-color first frame’s color resolution as one bit', () => {
    const gif = sheetOf([50, 50], [50, 90]).gif(20)
    expect(gif[10]! & 0x70).toBe(0)
  })

  it('writes every frame after the first transparent where it leaves a pixel standing', () => {
    const gif      = sheetOf([50, 90], [50, 50]).gif(20)
    const controls = [...gif.subarray(1).keys()].filter(at => gif.readUInt16BE(at) === 0x21_f9)
    expect(controls.map(at => gif[at + 3]! & 1)).toStrictEqual([0, 1])
  })
})
