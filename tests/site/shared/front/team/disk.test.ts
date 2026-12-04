import { describe, expect, it } from 'vitest'

import { face, reverse } from '../../../../../docs/.vitepress/lib/shared/front/team/disk.ts'
import * as schemas      from '../../../../../docs/.vitepress/lib/shared/front/team/schemas.ts'
import * as markup       from '../../../common/harness/markup.ts'

/**
 * A glyph standing in for each service's, on a box twice as wide as it is
 * high, so a mark's own box reads the glyph's.
 */
const GLYPHS = {
  github   : { body: '<path d="M0 0h48v24H0z"/>', height: 24, width: 48 },
  linkedin : { body: '<path d="M0 0h24v24H0z"/>', height: 24, width: 24 }
}
/**
 * The middle of a coin's box.
 */
const MIDDLE = schemas.STRUCK.size / 2
const PARTY  = {
  called : 'Ada',
  label  : 'Ada Lovelace, an author',
  name   : 'Ada Lovelace',
  place  : 'Roux Institute',
  role   : 'Author'
}
const BARE  = markup.elementsIn(face(PARTY, 'c1'))
const DRAWN = markup.elementsIn(face({ ...PARTY, drawing: { href: '/ada.webp', shows: 'Ada, drawn' } }, 'c0'))
/**
 * A teammate giving both profiles.
 */
const PAIRED = {
  ...PARTY,
  login    : 'ada',
  profiles : [['github', 'https://github.com/ada'], ['linkedin', 'https://www.linkedin.com/in/ada/']] as const
}
/**
 * The teammate's coin turned over to both marks, and to GitHub's alone.
 */
const BACK  = markup.elementsIn(reverse(PAIRED, GLYPHS, 'b0'))
const LONE  = markup.elementsIn(reverse({ ...PAIRED, profiles: [PAIRED.profiles[0]] }, GLYPHS, 'b1'))
const LINKS = markup.partsOf(BACK, 'tr-disk-link')

/**
 * The words the line of lettering carrying the class `named` stamps.
 */
const lettered = (held: readonly markup.Held[], named: string): string =>
  markup.wordsIn(held, markup.partOf(held, named), 'textPath').join('')

/**
 * A length on a coin as a share of its size, written as a percentage to
 * thousandths, as a mark's style places it.
 */
const share = (value: number): string => `${Math.round(value / schemas.STRUCK.size * 100 * 1000) / 1000}%`

/**
 * Each custom property a mark's link sets in its style, by name.
 */
const styled = (link: markup.Held['node']): Record<string, string> => Object.fromEntries(
  markup.attributeOf(link, 'style')!.split(';').map(one => one.split(':') as [string, string]))

describe('a party’s coin face up', () => {
  const { drawing, size } = schemas.STRUCK

  it.each([
    { part: 'tr-disk-face',  radius: schemas.STRUCK.face },
    { part: 'tr-disk-lip',   radius: schemas.STRUCK.lip },
    { part: 'tr-disk-inner', radius: schemas.STRUCK.inner }
  ])('rings the $part at radius $radius about the middle of its box', ({ part, radius }) => {
    expect(markup.placed(markup.partOf(DRAWN, part), 'cx', 'cy', 'r')).toStrictEqual([MIDDLE, MIDDLE, radius])
    expect(markup.attributeOf(DRAWN[0]!.node, 'viewBox')).toBe(`0 0 ${size} ${size}`)
  })

  it('stamps the name over the top of the rim in capitals, with its rule beneath it', () => {
    expect(lettered(DRAWN, 'tr-disk-name')).toBe('ADA LOVELACE')
    expect(['href', 'startOffset'].map(name => markup.attributeOf(
      DRAWN.find(one => one.node.tag === 'textPath')!.node, name))).toStrictEqual(['#c0-names', '50%'])
    expect(markup.attributeOf(markup.partOf(DRAWN, 'tr-disk-rule'), 'pathLength')).toBe('1')
  })

  it('cuts its drawing to a circle on its own paper, framed, named for who it shows', () => {
    const image = DRAWN.find(one => one.node.tag === 'image')!.node
    expect(['href', 'aria-label', 'role', 'clip-path'].map(name => markup.attributeOf(image, name)))
      .toStrictEqual(['/ada.webp', 'Ada, drawn', 'img', 'url(#c0-cut)'])
    expect(markup.placed(image, 'x', 'y', 'width', 'height'))
      .toStrictEqual([MIDDLE - drawing, MIDDLE - drawing, drawing * 2, drawing * 2])
    expect(['tr-disk-paper', 'tr-disk-frame'].map(part => markup.placed(markup.partOf(DRAWN, part), 'r')))
      .toStrictEqual([[drawing], [drawing]])
    expect(markup.carrying(DRAWN, 'id', 'c0-cut').node.tag).toBe('clipPath')
  })

  it('crosses the survey mark at its middle where no drawing stands yet', () => {
    const { arm, ring } = schemas.STRUCK.cross
    const [cross, held] = markup.partsOf(BARE, 'tr-disk-cross')
    expect(markup.numbersOf(markup.attributeOf(cross!, 'd')))
      .toStrictEqual([MIDDLE - arm, MIDDLE, MIDDLE + arm, MIDDLE, MIDDLE - arm, MIDDLE + arm])
    expect(markup.placed(held!, 'cx', 'cy', 'r')).toStrictEqual([MIDDLE, MIDDLE, ring])
    expect(BARE.filter(one => ['image', 'clipPath'].includes(one.node.tag))).toStrictEqual([])
  })

  it('reads as a group named by the sentence the party gives it, its lettering hidden', () => {
    expect(['role', 'aria-label'].map(name => markup.attributeOf(DRAWN[0]!.node, name)))
      .toStrictEqual(['group', PARTY.label])
    expect(new Set(DRAWN.filter(one => one.node.tag === 'text')
      .map(one => markup.attributeOf(one.node, 'aria-hidden')))).toStrictEqual(new Set(['true']))
  })
})

describe('a teammate’s coin turned over', () => {
  it('stamps the name over the top and the GitHub login along the foot', () => {
    expect(['tr-disk-name', 'tr-disk-login'].map(named => lettered(BACK, named)))
      .toStrictEqual(['ADA LOVELACE', 'ADA'])
    expect(['role', 'aria-label'].map(name => markup.attributeOf(BACK[0]!.node, name)))
      .toStrictEqual(['group', 'Ada Lovelace’s profiles'])
  })

  it('lays a plate the size of a drawing under the marks', () => {
    expect(markup.placed(markup.partOf(BACK, 'tr-disk-plate'), 'cx', 'cy', 'r'))
      .toStrictEqual([MIDDLE, MIDDLE, schemas.STRUCK.drawing])
  })

})

describe('the marks on a teammate’s turned coin', () => {
  const profiles = PAIRED.profiles
    .map(([service, href], at) => ({ at, href, named: schemas.NAMED[service], service }))

  it.each(profiles)('links the $named mark to $href, off the site, under a name a screen reader says',
    ({ at, href, named, service }) => {
      const link = LINKS[at]!
      expect(['href', 'aria-label', 'data-service', 'rel', 'target']
        .map(name => markup.attributeOf(link, name)))
        .toStrictEqual([href, `Ada Lovelace on ${named}`, service, 'noreferrer', '_blank'])
    })

  it.each([
    { at: 0, side: -1 },
    { at: 1, side: 1 }
  ])('stands mark $at of a pair its side of the middle, gliding to the middle as the other steps aside',
    ({ at, side }) => {
      const { apart, reach, size } = schemas.MARKS.pair
      const { aside, grown, kept } = schemas.MARKS.stage
      const link                   = LINKS[at]!
      const x                      = MIDDLE + side * apart
      expect(styled(link)).toStrictEqual({
        '--tm-mark-aside' : share(side * aside),
        '--tm-mark-at'    : `${share(x)} ${share(MIDDLE)}`,
        '--tm-mark-grown' : String(grown),
        '--tm-mark-kept'  : String(kept),
        '--tm-mark-to'    : share(-side * apart)
      })
      const held = BACK.filter(one => one.above.includes(link))
      expect(markup.placed(markup.partOf(held, 'tr-disk-reach'), 'cx', 'cy', 'r'))
        .toStrictEqual([x, MIDDLE, reach])
      expect(markup.placed(markup.partOf(held, 'tr-disk-glyph'), 'x', 'y', 'width', 'height'))
        .toStrictEqual([x - size / 2, MIDDLE - size / 2, size, size])
    })

})

describe('a mark alone on a teammate’s turned coin', () => {
  it('stands a mark alone at the middle, larger, growing by its own share and stepping nowhere', () => {
    const { reach, size } = schemas.MARKS.alone
    const [link]          = markup.partsOf(LONE, 'tr-disk-link')
    expect(styled(link!)).toMatchObject({
      '--tm-mark-aside' : '0%',
      '--tm-mark-grown' : String(schemas.MARKS.stage.lone),
      '--tm-mark-to'    : '0%'
    })
    expect(markup.placed(markup.partOf(LONE, 'tr-disk-reach'), 'r')).toStrictEqual([reach])
    expect(markup.placed(markup.partOf(LONE, 'tr-disk-glyph'), 'width')).toStrictEqual([size])
  })

  it('draws each mark from its service’s own glyph, carried in three nested legs inside its link', () => {
    const glyphs = markup.partsOf(BACK, 'tr-disk-glyph')
    const above  = BACK.find(one => one.node === glyphs[0])!.above
    expect(glyphs.map(glyph => ['viewBox', 'aria-hidden'].map(name => markup.attributeOf(glyph, name))))
      .toStrictEqual([['0 0 48 24', 'true'], ['0 0 24 24', 'true']])
    expect(above.slice(-3).map(markup.classesOf))
      .toStrictEqual([['tr-disk-glide'], ['tr-disk-leg'], ['tr-disk-grow']])
  })
})
