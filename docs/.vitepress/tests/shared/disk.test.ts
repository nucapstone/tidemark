import title                    from '../../../assets/title.svg?raw'
import { describe, expect, it } from 'vitest'

import { benchmarkDisk }                                from '../../lib/shared/disk.ts'
import { DISK }                                         from '../../lib/shared/front-schemas.ts'
import { attributeOf, carrying, classesOf, elementsIn } from '../common/markup.ts'

const STAMPING = {
  address     : 'tidemark.fyi',
  affiliation : ['Roux Institute', 'Northeastern University'],
  authors     : ['Kaylee Faherty', 'Emma Morse', 'James Parkington']
}
const DRAWN = benchmarkDisk(STAMPING)
const HELD  = elementsIn(DRAWN)

/**
 * How far a point stands from the disk's middle, and how many degrees round
 * from the top it stands, clockwise.
 */
const polar = (x: number, y: number): [radius: number, degrees: number] =>
  [Math.hypot(x - 160, y - 160), Math.atan2(x - 160, 160 - y) * 180 / Math.PI]

const numbersOf = (text: string): number[] =>
  [...text.matchAll(/-?[\d.]+/gu)].map(([number]) => Number(number))

const partOf = (named: string) => partsOf(named)[0]!

const partsOf = (named: string) =>
  HELD.filter(one => classesOf(one.node).includes(named)).map(one => one.node)

const placed = (part: ReturnType<typeof partOf>, ...names: string[]): number[] =>
  names.map(name => Number(attributeOf(part, name)))

describe('the benchmark disk', () => {
  it.each([
    { part: 'tm-disk-face',  radius: 148 },
    { part: 'tm-disk-lip',   radius: 140 },
    { part: 'tm-disk-inner', radius: 100 }
  ])('rings the $part at radius $radius about the middle of its 320 box', ({ part, radius }) => {
    expect(placed(partOf(part), 'cx', 'cy', 'r')).toStrictEqual([160, 160, radius])
    expect(attributeOf(HELD[0]!.node, 'viewBox')).toBe('0 0 320 320')
  })

  // The foot's path reaches 85 degrees either side of the bottom, which is 95 either side of the top.
  it.each([
    { id: 'tm-disk-names', over: 1, radius: 116.4, reach: 110 },
    { id: 'tm-disk-foot',  over: 0, radius: 123.5, reach: 95  }
  ])('runs $id at radius $radius, $reach degrees either side of the top', ({ id, over, radius, reach }) => {
    const [x0, y0, r, , , large, turn, x1, y1] = numbersOf(attributeOf(carrying(HELD, 'id', id).node, 'd')!)
    const ends = [polar(x0!, y0!), polar(x1!, y1!)]
    expect(r).toBe(radius)
    expect(ends.map(([from, degrees]) => [Math.round(from * 10) / 10, Math.round(degrees)]))
      .toStrictEqual([[radius, -reach], [radius, reach]])
    expect([large, turn]).toStrictEqual([over, over])
  })

  it('centers both lines of lettering just past halfway, since trailing spacing pulls them back', () => {
    const paths = HELD.filter(one => one.node.tag === 'textPath')
    expect(paths.map(one => attributeOf(one.node, 'startOffset'))).toStrictEqual(['50.19%', '50.19%'])
    expect(paths.map(one => attributeOf(one.node, 'href'))).toStrictEqual(['#tm-disk-names', '#tm-disk-foot'])
  })

  it('stamps the authors over the top and the affiliation along the foot, each set in capitals', () => {
    expect(DRAWN).toContain('>KAYLEE FAHERTY · EMMA MORSE · JAMES PARKINGTON<')
    expect(DRAWN).toContain('>ROUX INSTITUTE · NORTHEASTERN UNIVERSITY<')
  })

})

describe('the stamping inside the rim', () => {
  it('sets a dot either side at radius 120, 98 degrees from the top', () => {
    const dots = partsOf('tm-disk-dot').map(dot => polar(...placed(dot, 'cx', 'cy') as [number, number]))
    expect(dots.map(([radius, degrees]) => [Math.round(radius), Math.round(degrees)]))
      .toStrictEqual([[120, -98], [120, 98]])
    expect(partsOf('tm-disk-dot').map(dot => placed(dot, 'r'))).toStrictEqual([[2], [2]])
  })

  it('crosses the survey mark at 123.1 down, with arms 16 long about a ring of 3', () => {
    const [cross, ring] = partsOf('tm-disk-cross')
    expect(numbersOf(attributeOf(cross!, 'd')!)).toStrictEqual([152, 123.1, 168, 160, 115.1, 131.1])
    expect(placed(ring!, 'cx', 'cy', 'r')).toStrictEqual([160, 123.1, 3])
  })

  it('nests the hero’s own wordmark 160 wide on the middle, without the sheet that colors the hero', () => {
    const mark               = partOf('tm-disk-mark')
    const box                = /viewBox="([^"]+)"/u.exec(title)![1]!
    const [, , across, down] = box.split(' ').map(Number)
    const scale              = 160 / across!
    expect(attributeOf(mark, 'viewBox')).toBe(box)
    expect(placed(mark, 'x', 'width')).toStrictEqual([80, 160])
    expect(placed(mark, 'height')[0]).toBeCloseTo(down! * scale, 1)
    expect(placed(mark, 'y')[0]).toBeCloseTo(160 - DISK.mark.ink * scale, 1)
    expect(DRAWN).not.toContain('<style')
    expect(mark.children).toHaveLength(title.match(/<path /gu)!.length)
  })

  it('stamps the address under the wordmark', () => {
    expect(placed(partOf('tm-disk-address'), 'x', 'y')).toStrictEqual([161, 193.8])
    expect(DRAWN).toContain('>TIDEMARK.FYI</text>')
  })

  it('reads as one sentence naming everyone stamped on it', () => {
    expect(attributeOf(HELD[0]!.node, 'aria-label')).toBe(
        'A benchmark disk stamped with Kaylee Faherty, Emma Morse, and James Parkington around its rim, '
      + 'Roux Institute and Northeastern University along its foot, and the wordmark over tidemark.fyi'
    )
  })
})
