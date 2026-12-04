import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { opacityOf }               from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { SOUNDINGS }               from '../../../../docs/.vitepress/lib/shared/front/aloft/terrain.ts'
import { PALETTE }                 from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { Reel }                    from '../../../../docs/.vitepress/lib/shared/reel/reel.ts'
import { REELING }                 from '../../../../docs/.vitepress/lib/shared/reel/schemas.ts'
import * as markup                 from '../../common/harness/markup.ts'
import { FRAMES, GROUND, sheetOf } from '../../common/reel/frames.ts'
import { filmOf }                  from '../../common/reel/gif.ts'

const DRAWN = FRAMES.map(frame => frame.marks.join(''))
/**
 * A frame with a pass's light standing on the water.
 */
const LIT   = DRAWN.find(marks => marks.includes('tr-cycle-glow'))!

/**
 * The fill each pin in `marks` takes, in the order the frame draws them.
 */
const fillsOf = (marks: string): string[] =>
  [...marks.matchAll(/class="tr-cycle-pin" fill-opacity="(?<fill>[^"]+)"/gu)].map(({ groups }) => groups!.fill!)

describe('the file the README embeds', () => {
  it('stands committed as one loop of the lap a reel plays, at its width and delay and inside its budget', async () => {
    const { file }                      = Reel.of(() => FRAMES, import.meta.url)
    const { delay, loop, pages, width } = await filmOf(file)
    expect([width, loop, pages, new Set(delay), fs.statSync(file).size <= REELING.budget])
      .toStrictEqual([REELING.width, 0, FRAMES.length, new Set([REELING.delay]), true])
  })
})

describe('the ruler beneath the plate', () => {
  it('draws the ruler and the craft flying its lane on every frame', () => {
    expect(DRAWN.filter(marks => !['tr-cycle-axis', 'tr-cycle-craft'].every(mark => marks.includes(mark)))).toStrictEqual([])
  })
})

describe('the lines the reel runs', () => {
  const lines = DRAWN.flatMap(marks => [...marks.matchAll(/<path[^>]*stroke-dasharray="[^"]*"[^>]*>/gu)].map(([line]) => line))

  it('runs a line across the plate and the ruler, above both', () => {
    const running = DRAWN.find(marks => marks.includes('stroke-linecap="round"'))!
    expect(running.indexOf('stroke-linecap="round"')).toBeGreaterThan(running.lastIndexOf('tr-cycle-axis'))
  })

  it('counts each line’s dashes in its own length, since resvg reads no `pathLength`', () => {
    const gaps = lines.map(line => Number(/stroke-dasharray="\S+ (?<gap>\S+)"/u.exec(line)!.groups!.gap))
    expect(Math.min(...gaps)).toBeGreaterThan(3)
  })

  it.each([
    { hue: PALETTE.apricot, name: 'the north' },
    { hue: PALETTE['seacaller-lift'], name: 'the south' }
  ])('sets a line off in the hue of a pass flying $name, written as a color', ({ hue }) => {
    expect(lines).toContainEqual(expect.stringContaining(`stroke="${hue}"`))
  })
})

describe('the box the plate stands in', () => {
  it('keeps the plate’s layers inside the reel’s whole box, reaching its foot beneath the ruler', () => {
    const held    = markup.elementsIn(DRAWN[0]!)
    const layers  = markup.carrying(held, 'class', 'tr-terrain')
    const kept    = String(markup.attributeOf(layers.node, 'clip-path')).slice('url(#'.length, -1)
    const at      = held.findIndex(({ node }) => markup.attributeOf(node, 'id') === kept)
    const [scale] = /scale\((?<scale>[\d.]+)\)/u.exec(DRAWN[0]!)!.slice(1).map(Number)
    const tall    = Number(markup.attributeOf(held[at + 1]!.node, 'height')) * scale!
    expect([held[at]!.node.tag, Math.round(tall)]).toStrictEqual(['clipPath', FRAMES[0]!.box[3]])
  })
})

describe('the band the ruler stands in', () => {
  it('lays a wash from the plate’s own height to the reel’s foot, over the plate and beneath the ruler', () => {
    const band = /<rect class="tr-reel-band" height="(?<height>[\d.]+)" width="(?<width>\d+)" y="(?<y>[\d.]+)"/u
      .exec(DRAWN[0]!)!.groups!
    expect([Number(band.y) + Number(band.height), Number(band.width),
      DRAWN[0]!.indexOf('tr-reel-band') < DRAWN[0]!.indexOf('tr-cycle-axis')])
      .toStrictEqual([FRAMES[0]!.box[3], REELING.width, true])
  })

  it('washes the band in the reel’s ground, which the plate shows through', async () => {
    const rule = /\.tr-reel-band\s*\{\s*fill:\s*(?<fill>#[0-9a-f]+);\s*fill-opacity:\s*(?<opacity>[\d.]+);/u
      .exec(await sheetOf())!.groups!
    expect(rule.fill).toBe(GROUND)
    expect(Number(rule.opacity)).toBeGreaterThan(0)
    expect(Number(rule.opacity)).toBeLessThan(1)
  })
})

describe('the pins on the ruler', () => {
  it('draws each pin hollow until the satellite reaches its pass', () => {
    expect(new Set(fillsOf(DRAWN[0]!))).toStrictEqual(new Set([opacityOf(0)]))
  })

  it('fills a pin once the satellite reaches its pass', () => {
    expect(DRAWN.flatMap(fillsOf).filter(fill => fill !== opacityOf(0))).not.toStrictEqual([])
  })
})

describe('the swaths beneath the coast', () => {
  it('lays the swaths beneath the shore’s pen line', () => {
    expect(LIT.indexOf('tr-cycle-glow')).toBeLessThan(LIT.indexOf('tr-coast'))
  })
})

describe('the ground beneath the swaths', () => {
  it('lays the ground the same on every frame', () => {
    const grounds = DRAWN.map(marks => /<rect[^>]*tr-terrain-sea.*?(?=<g )/su.exec(marks)![0])
    expect(new Set(grounds).size).toBe(1)
  })

  it('lays the land and the water beneath the swaths', () => {
    expect(LIT.lastIndexOf('tr-terrain-land')).toBeLessThan(LIT.indexOf('tr-cycle-swath'))
  })

  it('holds each level’s path once in a frame, which every use of it reaches', () => {
    const held   = markup.elementsIn(DRAWN[0]!)
    const levels = held.filter(({ node }) =>
      String(markup.attributeOf(node, 'href')).startsWith('#tm-reel-level-'))
    const paths  = levels.map(({ node }) => markup.attributeOf(node, 'href')!.slice(1))
    expect(paths.map(id => markup.carrying(held, 'id', id).node.tag))
      .toStrictEqual(SOUNDINGS.levels.map(() => 'path'))
  })
})

describe('the paint the swaths take', () => {
  it('lights the water in the passes’ apricot over land resvg reads as one color', async () => {
    const sheet = await sheetOf()
    const rules = [String.raw`\.tr-cycle-swath\s*\{\s*color:\s*${PALETTE.apricot}`,
                   String.raw`\.tr-terrain-land\s*\{\s*fill:\s*#[0-9a-f]+\s*[;}]`]
    expect(rules.map(rule => new RegExp(rule, 'u').test(sheet))).toStrictEqual([true, true])
  })
})
