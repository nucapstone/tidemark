import fs   from 'node:fs'
import path from 'node:path'

import * as svg                 from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { PAINTS, of }               from '../../../lib/shared/drawing/paint.ts'
import { PALETTE, SCHEMES }         from '../../../lib/shared/identity/palette.ts'
import type { Motion }              from '../../../lib/shared/reel/frames.ts'
import { Reel }                     from '../../../lib/shared/reel/reel.ts'
import { REELING }                  from '../../../lib/shared/reel/schemas.ts'
import { colorAt, timing, widthOf } from '../../common/reel/gif.ts'

/**
 * The box of a reel small enough to encode in a case, a few pixels across,
 * beside that reel.
 */
const BOX: svg.Box = [0, 0, 24, 12]
const SMALL        = { ...REELING, width: BOX[2] }

/**
 * A motion of one frame for each of `marks`, each frame the mark laid alone on
 * the ground resvg fills it with.
 */
const motionOf = (marks: readonly string[]): Motion => () =>
  marks.map(mark => ({ box: BOX, label: 'A swatch', marks: [mark] }))

/**
 * A mark that fills a small reel's frame in the paint `mark` names.
 */
const swatch = (mark: 'ground' | 'sea'): string =>
  svg.el('rect', { class: of(mark), height: BOX[3], width: BOX[2] })

/**
 * The marks of a slow fade, a small reel's sea rising a little each frame,
 * little enough for the reel's hold to keep it until a refresh.
 */
const FADE = Array.from({ length: 13 }, (_, step) => {
  const opacity = svg.fixed(0.2 + step * 0.06, 3)
  return svg.el('rect', { class: of('sea'), height: BOX[3], opacity: opacity, width: BOX[2] })
})

describe('a reel as a file', () => {
  it('writes the README’s reel under the repository’s root, the folder holding the README', () => {
    const reel = Reel.of(motionOf([]), import.meta.url)
    expect([reel.file, fs.existsSync(path.join(reel.root, '.github/README.md'))])
      .toStrictEqual([path.join(reel.root, REELING.file), true])
  })

  it('stands across the full width of the README’s column', () => {
    const reel   = Reel.of(motionOf([]), import.meta.url)
    const readme = fs.readFileSync(path.join(reel.root, '.github/README.md'), 'utf8')
    expect(readme).toMatch(/<img src="\.\.\/docs\/assets\/reel\.gif" alt="[^"]+" width="100%">/u)
  })

  it('sets its words in faces whose files the repository and KaTeX ship', () => {
    expect(Reel.of(motionOf([]), import.meta.url).fonts.filter(file => !fs.existsSync(file)))
      .toStrictEqual([])
  })

  it('rasterizes every frame the reel’s width across', async () => {
    const reel = Reel.of(motionOf([swatch('sea'), swatch('ground')]), import.meta.url, SMALL)
    const pngs = await reel.rasterized(reel.drawings)
    expect(await Promise.all(pngs.map(widthOf))).toStrictEqual([BOX[2], BOX[2]])
  })

  it.each(SCHEMES)('rasterizes every frame in its scheme, the %s ground the scheme’s own', async scheme => {
    const reel  = new Reel(motionOf(['<g/>']), [], '', { ...SMALL, scheme })
    const [png] = await reel.rasterized(reel.drawings)
    expect(await colorAt(png!, [BOX[2] / 2, BOX[3] / 2])).toBe(PALETTE[PAINTS[scheme].ground])
  })
})

describe('encoding a reel', () => {
  it('loops for good, showing each frame for the reel’s delay', async () => {
    const reel = new Reel(motionOf([swatch('sea'), swatch('ground'), swatch('sea')]), [], '', SMALL)
    expect(await timing(await reel.encoded())).toStrictEqual({ delay: Array.from({ length: 3 }, () => SMALL.delay), loop: 0 })
  })

  it('lengthens a frame’s showing by each frame after it drawn the same', async () => {
    const reel = new Reel(motionOf([swatch('sea'), swatch('sea'), swatch('ground')]), [], '', SMALL)
    expect((await timing(await reel.encoded())).delay).toStrictEqual([2 * SMALL.delay, SMALL.delay])
  })

  it('holds the slow tones as few frames as bring the reel inside its budget', async () => {
    const whole  = await new Reel(motionOf(FADE), [], '', SMALL).encoded()
    const fitted = await new Reel(motionOf(FADE), [], '', { ...SMALL, budget: whole.length - 1 }).encoded()
    expect([fitted.length < whole.length, (await timing(fitted)).delay.length < FADE.length])
      .toStrictEqual([true, true])
  })

  it('holds the slow tones no further apart than the reel’s longest hold', async () => {
    const whole = await new Reel(motionOf(FADE), [], '', SMALL).encoded()
    const spec  = { ...SMALL, budget: whole.length - 1, hold: { ...SMALL.hold, longest: SMALL.delay } }
    await expect(new Reel(motionOf(FADE), [], '', spec).encoded()).rejects.toThrow(/past its/u)
  })

  it('holds the slow tones no further apart than a longest hold falling between two frames', async () => {
    const whole = await new Reel(motionOf(FADE), [], '', SMALL).encoded()
    const spec  = { ...SMALL, budget: whole.length - 1, hold: { ...SMALL.hold, longest: 1.5 * SMALL.delay } }
    await expect(new Reel(motionOf(FADE), [], '', spec).encoded()).rejects.toThrow(/past its/u)
  })

  it('refuses a reel that runs past its budget, naming both sizes', async () => {
    const reel = new Reel(motionOf([swatch('sea'), swatch('ground')]), [], '', { ...SMALL, budget: 10 })
    await expect(reel.encoded()).rejects.toThrow(/^the reel takes \d+ bytes, past its 10$/u)
  })
})
