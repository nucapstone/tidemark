import * as svg from '@tidemark/kit/drawing'

import type { Letters, Rim } from './schemas.ts'
import { type Mark, of }     from '../../drawing/paint.ts'

/**
 * Which path a line of lettering runs along, over the top of the rim or under
 * its foot.
 */
type Course = 'foot' | 'names'

/**
 * One line of a rim's lettering, as the words it stamps beside the mark that
 * colors them.
 */
type Lettering = readonly [words: readonly string[], role: Mark]

/**
 * What stands between two words a line of lettering stamps.
 */
const SEPARATOR = ' · '

/**
 * The rule drawn along `d` beneath a name, measured as one length, so it
 * starts wholly in its pattern's gap and draws in along its whole length.
 */
export const ruling = (d: string): svg.Attributes => ({ class: of('disk-rule'), d, pathLength: 1 })

/**
 * How far `words` run set in `letters`, from the first letter's left edge to
 * the last letter's right, since the mono face sets every letter one width,
 * counting no spacing after the last.
 */
export const spanned = ({ advance, size, spacing }: Letters, words: string): number =>
  size * (words.length * (advance + spacing) - spacing)

/**
 * The unstruck disk a rim sets out, which strikes every part of a disk about
 * its `center`, standing `middle` across and as far down, meaning its rings,
 * its two lines of lettering, the dots between them, and the element a page
 * embeds it as, each path written under the disk's `id`.
 */
export class Blank<Spec extends Rim = Rim> {
  readonly center : svg.Point
  readonly id     : string
  readonly middle : number
  readonly spec   : Spec

  constructor(spec: Spec, id: string) {
    this.id     = id
    this.middle = spec.size / 2
    this.center = [this.middle, this.middle]
    this.spec   = spec
  }

  /**
   * Where a point stands `radius` from the middle, `degrees` clockwise from the
   * top.
   */
  at(radius: number, degrees: number): svg.Point {
    return svg.polar(this.center, radius, degrees - 90)
  }

  /**
   * The arc a rule draws `radius` from the middle beneath `words` stamped over
   * the top of the rim, as wide as its letters run, since the mono face sets
   * every letter one width.
   */
  ruled(words: string, radius: number): string {
    const half = spanned(this.spec.letters, words) / 2 / this.spec.names.radius / svg.DEGREE
    return this.#curve(radius, -half, half)
  }

  /**
   * The disk as a page embeds it, named for a screen reader as `label` and
   * holding `parts`, read as one image unless `role` names another.
   */
  root(label: string, parts: readonly string[], role = 'img'): string {
    const { size } = this.spec
    return svg.root([0, 0, size, size], { 'aria-label': label, class: of('disk'), role }, parts)
  }

  /**
   * One line of the rim's lettering, set in capitals in the rim's letters along
   * the path `course` names, centered where the record sets the middle of a
   * line. Every line is hidden from a screen reader, which reads the disk's own
   * name in their place.
   */
  stamped(course: Course, [words, role]: Lettering): string {
    const { size, spacing } = this.spec.letters
    return svg.el('text', {
      'aria-hidden'    : 'true',
      class            : `${of('disk-rim')} ${of(role)}`,
      'font-size'      : size,
      'letter-spacing' : `${spacing}em`
    }, [svg.el('textPath', {
      href          : `#${this.#path(course)}`,
      startOffset   : `${this.spec.centered}%`,
      'text-anchor' : 'middle'
    }, [svg.escape(words.join(SEPARATOR).toUpperCase())])])
  }

  /**
   * The rings the disk is struck with, the lettering `over` the top of the rim
   * and the line stamped `under` along its foot where one is given, and a dot
   * either side between them.
   */
  struck(over: readonly string[], under?: Lettering): string[] {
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
        svg.circle(this.center, this.spec[ring], { class: of(`disk-${ring}`) })),
      ...over,
      ...under ? [this.stamped('foot', under)] : [],
      ...[-dots.at, dots.at].map(at =>
        svg.circle(this.at(dots.radius, at), dots.size, { class: of('disk-dot') }))
    ]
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
