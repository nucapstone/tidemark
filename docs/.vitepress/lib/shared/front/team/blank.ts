import { type Disk, type Rim } from './schemas.ts'
import { OFFSITE }              from '../../site/constants.ts'
import * as svg                 from '../../drawing/svg.ts'

/**
 * One author stamped around the disk's rim, by name beside the address of the
 * GitHub profile the name links to.
 */
export interface Author {
  name    : string
  profile : string
}

/**
 * Which path a line of lettering runs along, over the top of the rim or under
 * its foot.
 */
type Course = 'foot' | 'names'

/**
 * One line of a rim's lettering, as the words it stamps beside the class that
 * colors them.
 */
type Lettering = readonly [words: readonly string[], role: string]

/**
 * What stands between two words a line of lettering stamps.
 */
const SEPARATOR = ' · '

/**
 * The unstruck disk a rim sets out, which strikes every part of a disk about
 * its middle, meaning its rings, its two lines of lettering, the dots between
 * them, and the element a page embeds it as, each path written under the
 * disk's `id`.
 */
export class Blank {
  readonly id     : string
  readonly middle : number
  readonly spec   : Rim

  constructor(spec: Rim, id: string) {
    this.id     = id
    this.middle = spec.size / 2
    this.spec   = spec
  }

  /**
   * Where a point stands `radius` from the middle, `degrees` clockwise from the
   * top.
   */
  at(radius: number, degrees: number): svg.Point {
    return svg.polar([this.middle, this.middle], radius, degrees - 90)
  }

  /**
   * Each author's name over the top of the rim, each a link to the author's
   * profile holding the name, a rule beneath it, and a band from `link.inner`
   * to `link.outer` over its whole span of the rim that takes the pointer, with
   * a dot between two names. Each name stands where it would in one line of
   * every name, centered as a stamped line is, since the mono face sets every
   * letter one width.
   *
   * Args:
   *   authors : Who the names belong to, in the order they run round.
   *   link    : How far each name's band and rule stand from the middle.
   */
  linked(authors: readonly Author[], link: Disk['link']): string[] {
    const { centered, letters, names } = this.spec
    const step                         = letters.size * (letters.advance + letters.spacing)
    const words                        = authors.map(author => author.name.toUpperCase())
    const midway                       = names.radius * 2 * names.span * svg.DEGREE * centered / 100
    const start                        = midway - words.join(SEPARATOR).length * step / 2
    const bearing                      = (along: number): number =>
      along / names.radius / svg.DEGREE - names.span

    return authors.flatMap((author, index) => {
      const word    = words[index]!
      const earlier = words.slice(0, index).map(before => before + SEPARATOR).join('')
      const from    = start + earlier.length * step
      const to      = from + word.length * step - letters.size * letters.spacing
      const ends    = [bearing(from), bearing(to)] as const
      const dot     = this.#lettered(
        'names', SEPARATOR.trim(), 'tm-disk-sep', { startOffset: from - 2 * step }
      )
      const named   = svg.el('a', {
        ...OFFSITE,
        'aria-label' : `${author.name} on GitHub`,
        class        : 'tm-disk-author',
        href         : author.profile
      }, [
        svg.el('path', { class: 'tm-disk-reach', d: this.#band(...ends, link.inner, link.outer) }),
        svg.el('path', { class: 'tm-disk-rule', d: this.#curve(link.rule, ...ends), pathLength: 1 }),
        this.#lettered('names', word, 'tm-disk-name', { startOffset: from })
      ])
      return index === 0 ? [named] : [dot, named]
    })
  }

  /**
   * The disk as a page embeds it, named for a screen reader as `label` and
   * holding `parts`, read as one image unless `role` names another.
   */
  root(label: string, parts: readonly string[], role = 'img'): string {
    const { size } = this.spec
    return svg.root([0, 0, size, size], { 'aria-label': label, class: 'tm-disk', role }, parts)
  }

  /**
   * One line of the rim's lettering, set in capitals along the path `course`
   * names, centered where the record sets the middle of a line.
   */
  stamped(course: Course, [words, role]: Lettering): string {
    return this.#lettered(course, words.join(SEPARATOR).toUpperCase(), role, {
      startOffset   : `${this.spec.centered}%`,
      'text-anchor' : 'middle'
    })
  }

  /**
   * The rings the disk is struck with, the lettering `over` the top of the rim
   * and the line stamped `under` along its foot, and a dot either side between
   * them.
   */
  struck(over: readonly string[], under: Lettering): string[] {
    const { dots, foot, names } = this.spec
    return [
      svg.el('defs', {}, [
        svg.el('path', { d: this.#curve(names.radius, -names.span, names.span), id: this.#path('names') }),
        svg.el('path', {
          d  : this.#curve(foot.radius, 180 + foot.span, 180 - foot.span),
          id : this.#path('foot')
        })
      ]),
      ...(['face', 'lip', 'inner'] as const).map(ring =>
        svg.circle([this.middle, this.middle], this.spec[ring], { class: `tm-disk-${ring}` })),
      ...over,
      this.stamped('foot', under),
      ...[-dots.at, dots.at].map(at =>
        svg.circle(this.at(dots.radius, at), dots.size, { class: 'tm-disk-dot' }))
    ]
  }

  /**
   * A band about the middle from `inner` to `outer`, running from `from`
   * degrees round to `to` and closed at each end by a half circle as deep as
   * the band.
   */
  #band(from: number, to: number, inner: number, outer: number): string {
    const cap = svg.fmt((outer - inner) / 2)
    return `${this.#curve(outer, from, to)} A${cap} ${cap} 0 0 1 ${this.#end(inner, to)} `
         + `${this.#sweep(inner, to, from)} A${cap} ${cap} 0 0 1 ${this.#end(outer, from)} Z`
  }

  /**
   * A path `radius` from the middle running from `from` degrees round to `to`,
   * clockwise over the top where `to` is the greater and back under the bottom
   * where it is not.
   */
  #curve(radius: number, from: number, to: number): string {
    return `M${this.#end(radius, from)} ${this.#sweep(radius, from, to)}`
  }

  /**
   * Where a point stands `radius` from the middle at `degrees`, written to
   * hundredths, because a tenth at the end of an arc this long moves the arc's
   * center by a third of a unit.
   */
  #end(radius: number, degrees: number): string {
    return this.at(radius, degrees).map(at => svg.fixed(at, 2)).join(' ')
  }

  /**
   * One line of lettering along the path `course` names, in the rim's letters,
   * placed along it by `place`. Every line is hidden from a screen reader,
   * which reads the disk's own name in their place, and each linked name's
   * own label where it links.
   */
  #lettered(course: Course, words: string, role: string, place: svg.Attributes): string {
    const { size, spacing } = this.spec.letters
    return svg.el('text', {
      'aria-hidden'    : 'true',
      class            : `tm-disk-rim ${role}`,
      'font-size'      : size,
      'letter-spacing' : `${spacing}em`
    }, [svg.el('textPath', { ...place, href: `#${this.#path(course)}` }, [svg.escape(words)])])
  }

  /**
   * The id the path a line of lettering runs along is written under.
   */
  #path(course: Course): string {
    return `${this.id}-${course}`
  }

  /**
   * The arc a path draws `radius` from the middle from wherever it stands
   * round to `to`, the long way where it turns past half a circle.
   */
  #sweep(radius: number, from: number, to: number): string {
    const large = Math.abs(to - from) > 180 ? 1 : 0
    return `A${svg.fmt(radius)} ${svg.fmt(radius)} 0 ${large} ${to > from ? 1 : 0} ${this.#end(radius, to)}`
  }
}
