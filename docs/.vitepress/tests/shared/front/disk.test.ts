import title                    from '../../../../assets/title.svg?raw'
import { describe, expect, it } from 'vitest'

import { benchmarkDisk, partnerDisk } from '../../../lib/shared/front/disk.ts'
import { DISK, PARTNER }              from '../../../lib/shared/front/schemas.ts'
import * as svg                       from '../../../lib/shared/svg.ts'
import * as markup                    from '../../common/markup.ts'

const STAMPING = {
  address     : 'tidemark.fyi',
  affiliation : ['Roux Institute', 'Northeastern University'],
  authors     : ['Kaylee Faherty', 'Emma Morse', 'James Parkington']
}
const DRAWN = benchmarkDisk(STAMPING)
const HELD  = markup.elementsIn(DRAWN)

/**
 * How far a point stands from the disk's middle, and how many degrees round
 * from the top it stands, clockwise.
 */
const polar = (x: number, y: number, middle = 160): [radius: number, degrees: number] =>
  [Math.hypot(x - middle, y - middle), Math.atan2(x - middle, middle - y) / svg.DEGREE]

const partOf = (named: string) => markup.partsOf(HELD, named)[0]!

describe('the benchmark disk', () => {
  it.each([
    { part: 'tm-disk-face',  radius: 148 },
    { part: 'tm-disk-lip',   radius: 140 },
    { part: 'tm-disk-inner', radius: 100 }
  ])('rings the $part at radius $radius about the middle of its 320 box', ({ part, radius }) => {
    expect(markup.placed(partOf(part), 'cx', 'cy', 'r')).toStrictEqual([160, 160, radius])
    expect(markup.attributeOf(HELD[0]!.node, 'viewBox')).toBe('0 0 320 320')
  })

  // The foot's path reaches 85 degrees either side of the bottom, which is 95 either side of the top.
  it.each([
    { id: 'tm-disk-names', over: 1, radius: 116.4, reach: 110 },
    { id: 'tm-disk-foot',  over: 0, radius: 123.5, reach: 95  }
  ])('runs $id at radius $radius, $reach degrees either side of the top', ({ id, over, radius, reach }) => {
    const arc                                   = markup.carrying(HELD, 'id', id).node
    const [x0, y0, r, , , large, turn, x1, y1] = markup.numbersOf(markup.attributeOf(arc, 'd'))
    const ends = [polar(x0!, y0!), polar(x1!, y1!)]
    expect(r).toBe(radius)
    expect(ends.map(([from, degrees]) => [Math.round(from * 10) / 10, Math.round(degrees)]))
      .toStrictEqual([[radius, -reach], [radius, reach]])
    expect([large, turn]).toStrictEqual([over, over])
  })

  it('centers both lines of lettering just past halfway, since trailing spacing pulls them back', () => {
    const paths = HELD.filter(one => one.node.tag === 'textPath')
    expect(paths.map(one => markup.attributeOf(one.node, 'startOffset'))).toStrictEqual(['50.19%', '50.19%'])
    expect(paths.map(one => markup.attributeOf(one.node, 'href')))
      .toStrictEqual(['#tm-disk-names', '#tm-disk-foot'])
  })

  it('stamps the authors over the top and the affiliation along the foot, each set in capitals', () => {
    expect(DRAWN).toContain('>KAYLEE FAHERTY · EMMA MORSE · JAMES PARKINGTON<')
    expect(DRAWN).toContain('>ROUX INSTITUTE · NORTHEASTERN UNIVERSITY<')
  })
})

describe('the stamping inside the rim', () => {
  it('sets a dot either side at radius 120, 98 degrees from the top', () => {
    const dots = markup.partsOf(HELD, 'tm-disk-dot')
      .map(dot => polar(...markup.placed(dot, 'cx', 'cy') as [number, number]))
    expect(dots.map(([radius, degrees]) => [Math.round(radius), Math.round(degrees)]))
      .toStrictEqual([[120, -98], [120, 98]])
    expect(markup.partsOf(HELD, 'tm-disk-dot').map(dot => markup.placed(dot, 'r'))).toStrictEqual([[2], [2]])
  })

  it('crosses the survey mark at 123.1 down, with arms 16 long about a ring of 3', () => {
    const [cross, ring] = markup.partsOf(HELD, 'tm-disk-cross')
    expect(markup.numbersOf(markup.attributeOf(cross!, 'd')))
      .toStrictEqual([152, 123.1, 168, 160, 115.1, 131.1])
    expect(markup.placed(ring!, 'cx', 'cy', 'r')).toStrictEqual([160, 123.1, 3])
  })

  it('nests the hero’s own wordmark 160 wide on the middle, without the sheet that colors the hero', () => {
    const mark               = partOf('tm-disk-mark')
    const box                = /viewBox="([^"]+)"/u.exec(title)![1]!
    const [, , across, down] = markup.numbersOf(box)
    const scale              = 160 / across!
    expect(markup.attributeOf(mark, 'viewBox')).toBe(box)
    expect(markup.placed(mark, 'x', 'width')).toStrictEqual([80, 160])
    expect(markup.placed(mark, 'height')[0]).toBeCloseTo(down! * scale, 1)
    expect(markup.placed(mark, 'y')[0]).toBeCloseTo(160 - DISK.mark.ink * scale, 1)
    expect(DRAWN).not.toContain('<style')
    expect(mark.children).toHaveLength(title.match(/<path /gu)!.length)
  })

  it('stamps the address under the wordmark', () => {
    expect(markup.placed(partOf('tm-disk-address'), 'x', 'y')).toStrictEqual([161, 193.8])
    expect(DRAWN).toContain('>TIDEMARK.FYI</text>')
  })

  it('reads as one sentence naming everyone stamped on it', () => {
    expect(markup.attributeOf(HELD[0]!.node, 'aria-label')).toBe(
        'A benchmark disk stamped with Kaylee Faherty, Emma Morse, and James Parkington around its rim, '
      + 'Roux Institute and Northeastern University along its foot, and the wordmark over tidemark.fyi'
    )
  })
})

const PARTNERED = {
  label : 'The Coastal Dynamics Lab, which holds the surveyed sensor elevations',
  name  : ['Coastal', 'Dynamics', 'Lab'],
  place : 'GMRI',
  role  : 'Stakeholder'
}
const STRUCK = partnerDisk(PARTNERED, 'tm-partner-0')
const PARTS  = markup.elementsIn(STRUCK)

/**
 * Where a point stands about a partner's disk, its radius to a tenth and its
 * degrees from the top whole.
 */
const standing = (x: number, y: number): number[] => {
  const [radius, degrees] = polar(x, y, 100)
  return [Math.round(radius * 10) / 10, Math.round(degrees)]
}

describe('a partner’s disk', () => {
  it.each([
    { part: 'tm-disk-face',  radius: 96 },
    { part: 'tm-disk-lip',   radius: 90 },
    { part: 'tm-disk-inner', radius: 64 }
  ])('rings the $part at radius $radius about the middle of its 200 box', ({ part, radius }) => {
    expect(markup.placed(markup.partsOf(PARTS, part)[0]!, 'cx', 'cy', 'r')).toStrictEqual([100, 100, radius])
    expect(markup.attributeOf(PARTS[0]!.node, 'viewBox')).toBe('0 0 200 200')
  })

  // Each path runs half the way round, from one side of the middle to the other, over the top or under it.
  it.each([
    { id: 'tm-partner-0-names', over: 1, radius: 73.5 },
    { id: 'tm-partner-0-foot',  over: 0, radius: 80.5 }
  ])('runs $id at radius $radius from one side of the middle round to the other', ({ id, over, radius }) => {
    const arc                            = markup.carrying(PARTS, 'id', id).node
    const [x0, y0, , , , , turn, x1, y1] = markup.numbersOf(markup.attributeOf(arc, 'd'))
    const ends                           = [standing(x0!, y0!), standing(x1!, y1!)]
    expect(ends).toStrictEqual([[radius, -90], [radius, 90]])
    expect(turn).toBe(over)
  })

  it('stamps the role over the top of its rim and the place along its foot, each set in capitals', () => {
    expect(STRUCK).toContain('>STAKEHOLDER<')
    expect(STRUCK).toContain('>GMRI<')
  })

  it('sets a rivet either side level with its middle, halfway across the rim', () => {
    const rivets = markup.partsOf(PARTS, 'tm-disk-dot').map(dot => markup.placed(dot, 'cx', 'cy'))
    expect(rivets).toStrictEqual([[23, 100], [177, 100]])
  })

  it('sets its name about the middle in as many lines as the name takes, a name of one line larger', () => {
    const lines = PARTS.filter(one => one.node.tag === 'tspan')
    const ys    = lines.map(one => Number(markup.attributeOf(one.node, 'y')))
    expect(lines.map(one => markup.attributeOf(one.node, 'x'))).toStrictEqual(['100', '100', '100'])
    expect(ys[1]! - 100).toBeCloseTo(PARTNER.name.size * PARTNER.name.drop, 0)
    const alone = markup.elementsIn(partnerDisk({ ...PARTNERED, name: ['GMRI'] }, 'tm-partner-1'))
    expect(markup.attributeOf(markup.partsOf(alone, 'tm-disk-partner')[0]!, 'font-size'))
      .toBe(String(PARTNER.name.solo))
  })

  it('reads as the sentence the partner gives it', () => {
    expect(markup.attributeOf(PARTS[0]!.node, 'aria-label')).toBe(PARTNERED.label)
  })
})
