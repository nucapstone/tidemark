import sharp, { type Metadata } from 'sharp'

import { UNCAPPED } from '../../../../docs/.vitepress/lib/shared/reel/toned.ts'

/**
 * The hex of the pixel `image` holds `at` its column and row.
 */
export async function colorAt(image: Buffer, [left, top]: readonly [number, number]): Promise<string> {
  const pixel = await sharp(image).extract({ height: 1, left: left, top: top, width: 1 })
    .removeAlpha()
    .raw()
    .toBuffer()
  return `#${pixel.toString('hex')}`
}

/**
 * Reads every frame of the GIF `gif`, however many pixels its frames stand to
 * together.
 */
export function filmOf(gif: Buffer | string): Promise<Metadata> {
  return sharp(gif, { ...UNCAPPED, animated: true }).metadata()
}

/**
 * How long each frame of the GIF `gif` holds, in milliseconds, beside how many
 * times it loops, where none means for good.
 */
export async function timing(gif: Buffer): Promise<{ delay: number[], loop: number }> {
  const { delay, loop } = await filmOf(gif)
  return { delay: delay!, loop: loop! }
}

/**
 * How many pixels across the image `image` stands.
 */
export async function widthOf(image: Buffer): Promise<number> {
  return (await sharp(image).metadata()).width
}
