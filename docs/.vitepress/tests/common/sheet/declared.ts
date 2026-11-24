import { type Declaration, type TokenOrValue, type Variable, transformStyleAttribute } from 'lightningcss'
import { type StyleValue, h }                                                          from 'vue'
import { renderToString }                                                              from 'vue/server-renderer'

import manifest from '../../../../package.json' with { type: 'json' }

import { PLACING }                                 from '../harness/markup.ts'
import { CLEAR, colorsIn }                         from './colors.ts'
import { curvesIn }                                from './curves.ts'
import { nameOf, picked, thousandth, tokensOf }    from './parsed.ts'

/**
 * Each unit that measures a distance, meaning every unit `site:lint` refuses
 * in a sheet but the two a time is written in.
 */
const DISTANCES = (manifest.stylelint.rules['unit-disallowed-list'][0] as string[]).filter(unit => !['ms', 's'].includes(unit))
/**
 * A length as `valuesIn` writes one, a number beside a unit that measures a
 * distance, which the parser gives a stroke width written as a bare number.
 */
const LENGTH = new RegExp(String.raw`^-?[\d.]+(?:${DISTANCES.join('|')})$`, 'u')
/**
 * A property that sets how much of a mark shows.
 */
const OPACITY = /opacity$/u
/**
 * A property that sets how large a box stands about its center or where it
 * stacks, each a step of a declared scale.
 */
const STEPPED = /^(?:--tm-closed|--tm-spread|--tw-scale-[xyz]|scale|z-index)$/u
/**
 * A length or a time of nothing, which needs no declared value.
 */
export const ZERO = /^-?[0.]+[a-z]*$/u

/**
 * The bare number a declaration sets, such as an opacity, a whole number the
 * parser types as an integer, such as a `z-index`, or a count a custom property
 * sets as its one token, to the thousandth, since the parser holds one in single
 * precision.
 */
const amountOf = (setting: Declaration): number | undefined => {
  const [only, ...rest] = tokensOf(setting)
  const counted = only?.type === 'token' && only.value.type === 'number' && rest.length === 0 ? only.value.value : undefined
  const whole   = setting.value as { type?: unknown, value?: unknown }
  const integer = whole.type === 'integer' && typeof whole.value === 'number' ? whole.value : undefined
  const held    = typeof setting.value === 'number' ? setting.value : integer ?? counted
  return held === undefined ? undefined : thousandth(held)
}

/**
 * The keyword a declaration sets where the parser types its whole value as that
 * keyword alone, such as the `relative` of a `position`.
 */
const keywordOf = (setting: Declaration): string | undefined => {
  const whole = setting.value as { type?: unknown }
  return typeof whole === 'object' && whole !== null && Object.keys(whole).length === 1 && typeof whole.type === 'string'
    ? whole.type
    : undefined
}

/**
 * Whether a custom property's whole value is `initial`, which leaves it unset.
 */
const leftUnset = (setting: Declaration): boolean => {
  if (setting.property !== 'custom') return false
  const [only, ...rest] = setting.value.value
  return only?.type === 'token' && only.value.type === 'ident' && only.value.value === 'initial'
    && rest.length === 0
}

/**
 * Every time a parsed value holds as a literal at any depth, in whole
 * milliseconds, as the parser types a duration or a delay, whether the
 * declaration is left as a token run or parsed into its property's own fields.
 * Flattening the nesting writes `200ms` back as `.2s`, which reads back a hair
 * off in single precision, so each time is rounded to the millisecond.
 */
const literalTimes = (value: unknown): string[] =>
  picked(value, ({ type, value: amount }) =>
    typeof amount === 'number' && (type === 'milliseconds' || type === 'seconds')
      ? `${Math.round(type === 'seconds' ? amount * 1000 : amount)}ms`
      : undefined)

/**
 * The outer and the inner display type a `display` declaration sets, as the
 * two-value syntax of CSS Display 3 writes them, such as `inline` and `flex`
 * for `inline-flex`, which the parser reads into a pair rather than a keyword.
 */
const typesOf = (setting: Declaration): string[] =>
  setting.property === 'display' && setting.value.type === 'pair'
    ? [setting.value.outside, setting.value.inside.type]
    : []

/**
 * Whether a parsed value runs an animation for good at any depth, as the
 * iteration count the parser reads it into or as a token it leaves in a run.
 */
const loopsIn = (value: unknown): boolean => picked(value, ({ type, value: held }) =>
  type === 'infinite' || type === 'ident' && held === 'infinite' ? true : undefined).length > 0

/**
 * Every bare number a parsed value holds at any depth, in order, such as the
 * weight and the line height a shorthand sets, each to the thousandth, since
 * the parser holds `1.6` a hair over it in single precision.
 */
const numbersIn = (value: unknown): number[] => picked(value, ({ type, value: held }) =>
  type === 'number' && typeof held === 'number' ? thousandth(held) : undefined)

const readsOf = (tokens: TokenOrValue[]): string[] => varsIn(tokens).map(read => read.name.ident)

/**
 * Every whole number, bare number, and percentage a parsed value holds at any
 * depth, each to the thousandth.
 */
const stepsIn = (value: unknown): string[] => picked(value, ({ type, value: held }) => {
  if (type === 'percentage' && typeof held === 'number') return `${thousandth(held * 100)}%`
  return (type === 'integer' || type === 'number') && typeof held === 'number' ? String(thousandth(held)) : undefined
})

/**
 * Every `var()` a token run reads, those inside another's fallback included.
 */
const varsIn = (tokens: TokenOrValue[]): Variable[] => tokens.flatMap(token => {
  if (token.type === 'var') return [token.value, ...varsIn(token.value.fallback ?? [])]
  if (token.type === 'function') return varsIn(token.value.arguments)
  return []
})

/**
 * Every length, keyword, and numeric font weight a parsed value holds at any
 * depth, in order, with a slice's `fill`, each length to the thousandth, since
 * the parser holds `1.4rem` a hair under it in single precision.
 */
export const valuesIn = (value: unknown): string[] => picked(value, ({ fill, type, unit, value: held }) => {
  if (type === 'keyword' && typeof held === 'string') return held
  if (typeof unit === 'string' && typeof held === 'number') return `${thousandth(held)}${unit}`
  if (type === 'ident' && typeof held === 'string') return held
  if (type === 'weight' && typeof held === 'number') return String(held)
  return fill === true ? 'fill' : undefined
})

/**
 * One declaration a rule makes, read once, as the name the parser files it
 * under beside what its value holds, meaning the custom properties it reads,
 * its literal times, its lengths, keywords, and numeric font weights, its
 * colors, its timing functions, the grow a `flex` shorthand sets, the display
 * types a `display` sets, the bare numbers it holds at any depth, a percentage it sets, the bare number it sets,
 * whether it runs an animation for good, and every length, stroke width, time,
 * opacity, curve, color, and step of a scale it writes out rather than reads.
 */
export class Declared {
  readonly amount  : number | undefined
  readonly colors  : string[]
  readonly curves  : string[]
  readonly grow    : number | undefined
  readonly keyword : string | undefined
  readonly loops   : boolean
  readonly name    : string
  readonly numbers : number[]
  readonly percent : number | undefined
  readonly reads   : string[]
  readonly steps   : string[]
  readonly times   : string[]
  readonly types   : string[]
  readonly unset   : boolean
  readonly values  : string[]

  private readonly vars : Variable[]

  constructor(setting: Declaration) {
    const shown  = (setting as { value?: { value?: { type: string, value: number } } }).value?.value
    this.amount  = amountOf(setting)
    this.colors  = colorsIn(setting.value)
    this.curves  = curvesIn(setting)
    this.grow    = (setting.value as { grow?: number }).grow
    this.keyword = keywordOf(setting)
    this.loops   = loopsIn(setting.value)
    this.name    = nameOf(setting)
    this.numbers = numbersIn(setting.value)
    this.percent = shown?.type === 'percentage' ? Math.round(shown.value * 10_000) / 100 : undefined
    this.vars    = varsIn(tokensOf(setting))
    this.reads   = this.vars.map(read => read.name.ident)
    this.steps   = STEPPED.test(this.name) && this.reads.length === 0 ? stepsIn(setting.value) : []
    this.times   = literalTimes(setting.value)
    this.types   = typesOf(setting)
    this.unset   = leftUnset(setting)
    this.values  = typeof setting.value === 'string' ? [setting.value] : valuesIn(setting.value)
  }

  /**
   * Every length, stroke width, time, opacity, curve, color, and step of a
   * scale the declaration writes out rather than reads from a custom property,
   * apart from a zero of a length, a time, or an opacity, and a color painting
   * nothing, which need no declared value.
   */
  get literals(): string[] {
    return [...this.values.filter(value => LENGTH.test(value)), ...this.times, ...this.opacities]
      .filter(value => !ZERO.test(value))
      .concat(this.curves, this.paints, this.steps)
  }

  /**
   * The opacity the declaration writes out, as the bare number the parser
   * reads whether the sheet wrote a number or a percentage.
   */
  get opacities(): string[] {
    return OPACITY.test(this.name) && this.amount !== undefined ? [String(this.amount)] : []
  }

  /**
   * Every color the declaration writes out, apart from one painting nothing.
   */
  get paints(): string[] {
    return this.colors.filter(color => !CLEAR.test(color))
  }

  /**
   * Whether a widget works the declaration's value out rather than reading it
   * from a declared scale, meaning a length that places or sizes a box from
   * what it lays out, what it measures, or what a reader sets, and an opacity,
   * which `flatOpacitiesIn` reads apart.
   */
  get worked(): boolean {
    return PLACING.test(this.name) || OPACITY.test(this.name)
  }

  /**
   * Each color the declaration writes out, beside the property writing it.
   */
  get tints(): string[] {
    return this.beside(this.paints)
  }

  /**
   * Each literal the declaration writes out, beside the property writing it.
   */
  get written(): string[] {
    return this.beside(this.literals)
  }

  /**
   * What each reading of the custom property `name` falls back on, as the
   * properties that fallback reads.
   */
  fallbacksOf(name: string): string[][] {
    return this.vars.filter(read => read.name.ident === name).map(read => readsOf(read.fallback ?? []))
  }

  /**
   * Each of `literals` beside the property writing it.
   */
  private beside(literals: readonly string[]): string[] {
    return literals.map(literal => `${this.name}: ${literal}`)
  }
}

/**
 * Every declaration a `style` attribute makes, each read once.
 */
export function declaredIn(attribute: string): Declared[] {
  const read: Declared[] = []
  transformStyleAttribute({
    code    : Buffer.from(attribute),
    visitor : { Declaration: setting => { read.push(new Declared(setting)) } }
  })
  return read
}

/**
 * Every declaration a component's `style` makes, by the property each sets,
 * as the server writes that style out.
 */
export async function declaredBy(style: StyleValue): Promise<Record<string, Declared>> {
  const [, written] = /style="([^"]*)"/u.exec(await renderToString(h('i', { style })))!
  return Object.fromEntries(declaredIn(written!).map(one => [one.name, one]))
}
