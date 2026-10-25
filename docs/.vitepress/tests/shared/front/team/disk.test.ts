import stamp                         from '../../../../lib/rendered/stamp.svg?raw'
import measured                      from '../../../../lib/rendered/title.json' with { type: 'json' }
import { type ElementNode, NodeTypes } from '@vue/compiler-dom'
import { describe, expect, it }      from 'vitest'

import * as svg                       from '../../../../lib/shared/drawing/svg.ts'
import { benchmarkDisk, partnerDisk } from '../../../../lib/shared/front/team/disk.ts'
import { DISK, PARTNER }              from '../../../../lib/shared/front/team/schemas.ts'
import * as markup                    from '../../../common/harness/markup.ts'

const STAMPING = {
  address     : 'tidemark.fyi',
  affiliation : ['Roux Institute', 'Northeastern University'],
  authors     : [
    { name: 'Ada Lovelace',    profile: 'https://github.com/ada' },
    { name: 'Grace Hopper',    profile: 'https://github.com/grace' },
    { name: 'Mary Somerville', profile: 'https://github.com/mary' }
  ]
}
const DRAWN = benchmarkDisk(STAMPING)
const HELD  = markup.elementsIn(DRAWN)
const LINKS = markup.partsOf(HELD, 'tm-disk-author')
/**
 * How far along the top line's path one letter and the spacing after it run.
 */
const STEP = DISK.letters.size * (DISK.letters.advance + DISK.letters.spacing)
/**
 * How long the top line's path runs.
 */
const STRETCH = DISK.names.radius * 2 * DISK.names.span * svg.DEGREE

/**
 * How far a point stands from the disk's middle, and how many degrees round
 * from the top it stands, clockwise.
 */
const polar = (x: number, y: number, middle = 160): [radius: number, degrees: number] =>
  [Math.hypot(x - middle, y - middle), Math.atan2(x - middle, middle - y) / svg.DEGREE]

/**
 * Where each point a path's numbers name stands about the middle, as its
 * radius beside its degrees.
 */
const standingOn = (path: ElementNode, at: readonly number[]): number[] => {
  const numbers = markup.numbersOf(markup.attributeOf(path, 'd'))
  return at.flatMap(index => polar(numbers[index]!, numbers[index + 1]!))
}

/**
 * The words a line of lettering stamps, and how far along its path it starts.
 */
const lettering = (text: ElementNode): [words: string, start: number] => {
  const along = text.children.find(child => child.type === NodeTypes.ELEMENT)!
  const words = along.children.map(child => child.type === NodeTypes.TEXT ? child.content : '').join('')
  return [words, Number(markup.attributeOf(along, 'startOffset'))]
}

/**
 * Where a name's letters begin and end round the rim, in degrees from the top.
 */
const spanOf = (text: ElementNode): number[] => {
  const [words, start] = lettering(text)
  return [start, start + words.length * STEP - DISK.letters.size * DISK.letters.spacing]
    .map(along => along / DISK.names.radius / svg.DEGREE - DISK.names.span)
}

/**
 * Each of `values` as a matcher that passes any number within a twentieth of
 * it, the nearest a point written to a tenth of a unit stands.
 */
const near = (values: readonly number[]) => values.map(value => expect.closeTo(value, 1))

/**
 * The part carrying the class `role` inside the link of the name at `index`.
 */
const inLink = (index: number, role: string): ElementNode =>
  markup.partsOf(HELD.filter(one => one.above.includes(LINKS[index]!)), role)[0]!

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

  it('centers the foot’s lettering just past halfway, since trailing spacing pulls it back', () => {
    const along = markup.partsOf(HELD, 'tm-disk-affiliation')[0]!.children[0] as ElementNode
    expect(['startOffset', 'text-anchor', 'href'].map(name => markup.attributeOf(along, name)))
      .toStrictEqual(['50.19%', 'middle', '#tm-disk-foot'])
    expect(DRAWN).toContain('>ROUX INSTITUTE · NORTHEASTERN UNIVERSITY<')
  })

  it('stamps every line of its lettering in the rim’s letters', () => {
    const lines = HELD.filter(one => markup.classesOf(one.node).includes('tm-disk-rim'))
    expect(new Set(lines.map(one => [markup.attributeOf(one.node, 'font-size'),
      markup.attributeOf(one.node, 'letter-spacing')].join(' ')))).toStrictEqual(new Set(['10.5 0.16em']))
  })
})

describe('the authors’ names round the rim', () => {
  it.each(STAMPING.authors)(
    'links $name in capitals to $profile, opening off the site under a name a screen reader says',
    author => {
      const { name, profile } = author
      const link              = LINKS[STAMPING.authors.indexOf(author)]!
      expect(['href', 'aria-label', 'rel', 'target'].map(attribute => markup.attributeOf(link, attribute)))
        .toStrictEqual([profile, `${name} on GitHub`, 'noreferrer', '_blank'])
      expect(lettering(markup.partsOf(HELD.filter(one => one.above.includes(link)), 'tm-disk-name')[0]!)[0])
        .toBe(name.toUpperCase())
    })

  // Trailing spacing after the last letter counts in the line's length, as it does for a stamped line.
  it('runs the names and their dots one letter apart, as one line centered where the foot is', () => {
    const line  = HELD.filter(one => ['tm-disk-name', 'tm-disk-sep']
      .some(role => markup.classesOf(one.node).includes(role))).map(one => lettering(one.node))
    const ends  = line.slice(1).map(([, start], index) => {
      const [words, before] = line[index]!
      return (start - before) / STEP - words.length
    })
    const [first, last] = [line[0]!, line.at(-1)!]
    expect(ends.map(gap => Math.round(gap * 10) / 10)).toStrictEqual([1, 1, 1, 1])
    expect((first[1] + last[1] + last[0].length * STEP) / 2).toBeCloseTo(STRETCH * DISK.centered / 100, 0)
  })

  it.each([0, 1, 2])('reaches name %i’s link across a band over its whole span of the rim', index => {
    const reach              = inLink(index, 'tm-disk-reach')
    const [from, to]         = spanOf(markup.partsOf(HELD, 'tm-disk-name')[index]!)
    const { inner, outer }   = DISK.link
    const cap                = markup.numbersOf(markup.attributeOf(reach, 'd'))[9]
    expect(standingOn(reach, [0, 7, 14, 21]))
      .toEqual(near([outer, from!, outer, to!, inner, to!, inner, from!]))
    expect(cap).toBe((outer - inner) / 2)
  })

  it.each([0, 1, 2])('draws name %i’s rule along the rim beneath it, first letter to last', index => {
    const rule = inLink(index, 'tm-disk-rule')
    const span = spanOf(markup.partsOf(HELD, 'tm-disk-name')[index]!)
    expect(standingOn(rule, [0, 7])).toEqual(near(span.flatMap(degrees => [DISK.link.rule, degrees])))
    expect(markup.attributeOf(rule, 'pathLength')).toBe('1')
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

  it('nests the stamped wordmark with its ink 152 wide on the middle, without the hero’s sheet', () => {
    const mark               = partOf('tm-disk-mark')
    const box                = /viewBox="([^"]+)"/u.exec(stamp)![1]!
    const [, , across, down] = markup.numbersOf(box)
    const { ink }            = measured
    const scale              = DISK.mark.width / ink.wide
    const [x, y, width]      = markup.placed(mark, 'x', 'y', 'width')
    expect(markup.attributeOf(mark, 'viewBox')).toBe(box)
    expect(DISK.mark.width).toBe(152)
    expect(width).toBeCloseTo(across! * scale, 1)
    expect(markup.placed(mark, 'height')[0]).toBeCloseTo(down! * scale, 1)
    expect([x! + (ink.x0 + ink.x1) / 2 * scale, y! + (ink.y0 + ink.y1) / 2 * scale].map(Math.round))
      .toStrictEqual([160, 160])
    expect(DRAWN).not.toContain('<style')
    expect(mark.children).toHaveLength(stamp.match(/<path /gu)!.length)
  })

  it('stamps the address under the wordmark', () => {
    expect(markup.placed(partOf('tm-disk-address'), 'x', 'y')).toStrictEqual([161, 193.8])
    expect(DRAWN).toContain('>TIDEMARK.FYI</text>')
  })

  it('reads as a group named for everyone stamped on it, which says every line of its lettering', () => {
    expect(['role', 'aria-label'].map(name => markup.attributeOf(HELD[0]!.node, name))).toStrictEqual([
      'group',
        'A benchmark disk stamped with Ada Lovelace, Grace Hopper, and Mary Somerville around its rim, '
      + 'Roux Institute and Northeastern University along its foot, and the wordmark over tidemark.fyi'
    ])
    const hidden = HELD
      .filter(one => one.node.tag === 'text')
      .map(one => markup.attributeOf(one.node, 'aria-hidden'))
    expect(new Set(hidden)).toStrictEqual(new Set(['true']))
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

  it('reads as one image named by the sentence the partner gives it', () => {
    expect(['role', 'aria-label'].map(name => markup.attributeOf(PARTS[0]!.node, name)))
      .toStrictEqual(['img', PARTNERED.label])
  })
})
