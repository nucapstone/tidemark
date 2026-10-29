/**
 * The team's benchmark disk at the middle of the section, as its rim strikes it
 * with the affiliation, or with the role and the place of the party held, over
 * the top and along the foot. The wordmark's ink stands `mark.width` wide about
 * `mark.y`, and the address under it at `address`, in capitals `address.size`
 * high set `address.spacing` of their size apart. A plumb line hangs between
 * the two columns of names from `plumb.from` down to `plumb.to` above a bob of
 * `plumb.bob` at `plumb.y`. Each column stands `roll.within` from the line,
 * `roll.across` wide and `roll.down` deep from `roll.top`, its names
 * `roll.inset` in from its inner edge in capitals `roll.size` high, set
 * `roll.spacing` of their size apart, the first at its top and the last at its
 * foot, each baseline `roll.drop` of the size below where the name centers, and
 * each name's rule `roll.rule` of the size beneath its baseline.
 */
export interface Disk extends Rim {
  address : { size: number, spacing: number, x: number, y: number }
  mark    : { width: number, y: number }
  plumb   : { bob: number, from: number, to: number, y: number }

  roll: {
    across  : number
    down    : number
    drop    : number
    inset   : number
    rule    : number
    size    : number
    spacing : number
    top     : number
    within  : number
  }
}

/**
 * A service's glyph as the installed icon set files it, the markup it draws on
 * a box `width` across and `height` down.
 */
export interface Glyph {
  body   : string
  height : number
  width  : number
}

/**
 * Each service's glyph, under the name the installed icon set files it under.
 */
export type Glyphs = Readonly<Record<Service, Glyph>>

/**
 * The capitals a rim is stamped in, at a font size of `size` in the mono face,
 * which sets every letter `advance` of that size wide, and `spacing` of it
 * apart.
 */
export interface Letters {
  advance : number
  size    : number
  spacing : number
}

/**
 * How the GitHub and LinkedIn marks stand on a turned coin, as a pair and as
 * one alone. A mark the pointer rests on glides to the coin's middle and grows
 * by `stage.grown`, or by `stage.lone` where it stands alone, while the other
 * steps `stage.aside` farther out and shrinks to `stage.kept`.
 */
export interface Marks {
  alone : Spacing
  pair  : Spacing
  stage : { aside: number, grown: number, kept: number, lone: number }
}

/**
 * The rim a disk is struck with, on a square `size` across about its middle.
 * The face, the lip, and the inner ring each stand at their own radius. Its
 * lettering is stamped in `letters`, and the top line runs over a path of
 * `names.radius` reaching `names.span` degrees either side of the top, and the
 * foot's line runs under one of `foot.radius` reaching `foot.span` degrees
 * either side of the bottom, long enough that no glyph's middle leaves it,
 * since a glyph whose middle leaves its path is dropped. Both are centered
 * `centered` percent along their paths, because the spacing after the last
 * letter pulls centered text back. A dot of `dots.size` stands on
 * `dots.radius` at `dots.at` degrees either side of the top.
 */
export interface Rim {
  centered : number
  dots     : { at: number, radius: number, size: number }
  face     : number
  foot     : { radius: number, span: number }
  inner    : number
  letters  : Letters
  lip      : number
  names    : { radius: number, span: number }
  size     : number
}

/**
 * The coins about the badge, the authors at its left and the partners at its
 * right, in a box `box` across and down that grows to hold the longer side. On
 * a laptop the badge stands `badge` across at the middle, each coin `coin`
 * across, `gap` apart from its side's others and the nearest `clear` from the
 * badge's edge. On a phone the badge rests `lift` above the middle, grown by
 * `grown`, and rises to stand its own half and `top` below the box's top while
 * a side is out, the side's first row standing `lead` beneath it, and the box
 * grows no wider than `widest`. A coin gone back behind the badge waits
 * `shut.share` of the way out toward its place, at `shut.scale` of its size.
 */
export interface Roll {
  narrow: {
    badge  : number
    box    : readonly [across: number, down: number]
    coin   : number
    gap    : number
    grown  : number
    lead   : number
    lift   : number
    top    : number
    widest : number
  }

  shut : { scale: number, share: number }
  wide : { badge: number, box: readonly [number, number], clear: number, coin: number, gap: number }
}

export type Service = (typeof SERVICES)[number]

/**
 * How a set of marks stands on a turned coin, as how far each mark's middle
 * sits from the coin's, how far the still circle that takes the pointer
 * reaches about it, and how large it stands.
 */
interface Spacing {
  apart : number
  reach : number
  size  : number
}

/**
 * A coin struck like the badge but smaller, the party's name over the top of
 * its rim with the rule beneath it at `rule`, and its drawing cut to a circle
 * of `drawing` about its middle on its own paper, or, where no drawing stands
 * yet, a surveyor's cross whose arms reach `cross.arm` either side of the
 * middle about a ring of `cross.ring`.
 */
export interface Struck extends Rim {
  cross   : { arm: number, ring: number }
  drawing : number
  rule    : number
}

const LETTERS: Letters = { advance: 0.6, size: 10.5, spacing: 0.16 }
export const MARKS: Marks = {
  alone : { apart: 0, reach: 26, size: 40 },
  pair  : { apart: 25, reach: 21, size: 32 },
  stage : { aside: 19, grown: 1.5, kept: 0.62, lone: 1.25 }
}
/**
 * Each service by the name its mark's link gives it.
 */
export const NAMED: Readonly<Record<Service, string>> = { github: 'GitHub', linkedin: 'LinkedIn' }
export const ROLL: Roll = {
  shut   : { scale: 0.6, share: 0.12 },
  wide   : { badge: 320, box: [1120, 372], clear: 20, coin: 190, gap: 14 },
  narrow : {
    badge  : 296,
    box    : [360, 650],
    coin   : 166,
    gap    : 10,
    grown  : 1.12,
    lead   : 16,
    lift   : 30,
    top    : 10,
    widest : 460
  }
}
/**
 * Each service a teammate's mark links to, under the name the installed icon
 * set files its glyph under.
 */
export const SERVICES = ['github', 'linkedin'] as const
export const DISK: Disk = {
  address  : { size: 8, spacing: 0.2, x: 161, y: 140 },
  centered : 50.19,
  dots     : { at: 98, radius: 120, size: 2 },
  face     : 148,
  foot     : { radius: 123.5, span: 85 },
  inner    : 100,
  letters  : LETTERS,
  lip      : 140,
  mark     : { width: 121.6, y: 112 },
  names    : { radius: 116.4, span: 110 },
  plumb    : { bob: 3.4, from: 156, to: 222, y: 229 },
  size     : 320,
  roll     : {
    across  : 83,
    down    : 62,
    drop    : 0.36,
    inset   : 7,
    rule    : 0.3,
    size    : 11.8,
    spacing : 0.1,
    top     : 162,
    within  : 4.5
  }
}
export const STRUCK: Struck = {
  centered : 50,
  cross    : { arm: 22, ring: 4 },
  dots     : { at: 90, radius: 77, size: 2.2 },
  drawing  : 62.5,
  face     : 96,
  foot     : { radius: 80.5, span: 90 },
  inner    : 64,
  letters  : LETTERS,
  lip      : 90,
  names    : { radius: 73.5, span: 90 },
  rule     : 69.5,
  size     : 200
}
