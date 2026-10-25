/**
 * The benchmark disk the team is stamped on, with the authors over the top of
 * its rim and the affiliation along its foot. Each author's name links across
 * a band from `link.inner` to `link.outer` about the middle over its whole span
 * of the rim, and draws its rule at `link.rule`. The cross stands `cross.y`
 * down with arms `cross.arm` long about a ring, and the wordmark's ink stands
 * `mark.width` wide on the middle. The address stands under the wordmark at
 * `address`.
 */
export interface Disk extends Rim {
  address : { x: number, y: number }
  cross   : { arm: number, ring: number, y: number }
  link    : { inner: number, outer: number, rule: number }
  mark    : { width: number }
}

/**
 * The capitals a rim is stamped in, at a font size of `size` in the mono face,
 * which sets every letter `advance` of that size wide, and `spacing` of it
 * apart.
 */
interface Letters {
  advance : number
  size    : number
  spacing : number
}

/**
 * A partner's disk, struck like the team's but smaller, with the partner's role
 * over the top of its rim and its place along the foot. The name at the middle
 * stands in lines `name.size` high and `name.leading` of a size apart, a name of
 * one line `name.solo` high, each line's baseline `name.drop` of its size below
 * where the line centers.
 */
export interface Partnered extends Rim {
  name : { drop: number, leading: number, size: number, solo: number }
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

const LETTERS: Letters = { advance: 0.6, size: 10.5, spacing: 0.16 }
export const DISK: Disk = {
  address  : { x: 161, y: 193.8 },
  centered : 50.19,
  cross    : { arm: 16, ring: 3, y: 123.1 },
  dots     : { at: 98, radius: 120, size: 2 },
  face     : 148,
  foot     : { radius: 123.5, span: 85 },
  inner    : 100,
  letters  : LETTERS,
  link     : { inner: 111.6, outer: 128.6, rule: 113.2 },
  lip      : 140,
  mark     : { width: 152 },
  names    : { radius: 116.4, span: 110 },
  size     : 320
}
export const PARTNER: Partnered = {
  centered : 50,
  dots     : { at: 90, radius: 77, size: 2.2 },
  face     : 96,
  foot     : { radius: 80.5, span: 90 },
  inner    : 64,
  letters  : LETTERS,
  lip      : 90,
  name     : { drop: 0.34, leading: 1.16, size: 16, solo: 28 },
  names    : { radius: 73.5, span: 90 },
  size     : 200
}
