import { formatHex8 } from 'culori'
import {
  type Declaration, type EasingFunction, type RGBColor, type TokenOrValue, type Variable, transformStyleAttribute
} from 'lightningcss'

/**
 * A color as `colorsIn` writes one whose alpha is nothing, which paints
 * nothing, such as `transparent`.
 */
const CLEAR = /00$/u
/**
 * Each function a timing function is written as.
 */
export const CURVED = new Set(['cubic-bezier', 'linear', 'steps'])
/**
 * Each unit that measures a distance, which `site:lint` refuses in a sheet
 * beside the units of a time.
 */
export const DISTANCES = ['px', 'rem', 'em', 'ex', 'ch', 'lh', 'vw', 'vh', 'vmin', 'vmax', 'cqi', 'cqw', 'cqh', 'cqb']
/**
 * Each keyword a timing function is written as.
 */
export const EASINGS = new Set(['ease', 'ease-in', 'ease-in-out', 'ease-out', 'linear', 'step-end', 'step-start'])
/**
 * A length as `valuesIn` writes one, a number beside a unit that measures a
 * distance, which the parser gives a stroke width written as a bare number.
 */
const LENGTH = new RegExp(String.raw`^-?[\d.]+(?:${DISTANCES.join('|')})$`, 'u')
/**
 * A property that places or sizes a box.
 */
const PLACING = /^(?:(?:max-|min-)?(?:block-size|height|inline-size|width)|bottom|left|right|top|transform(?:-origin)?|translate)$/u
/**
 * A length or a time of nothing, which needs no declared value.
 */
const ZERO = /^-?[0.]+[a-z]*$/u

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
 * Every color a parsed value holds at any depth in sRGB, in order, as its
 * eight-digit hex, such as each stop of a gradient.
 */
const colorsIn = (value: unknown): string[] => picked(value, node => {
  const { alpha, b, g, r, type } = node as RGBColor
  return type === 'rgb'
    ? formatHex8({ alpha, b: b / 255, g: g / 255, mode: 'rgb', r: r / 255 })
    : undefined
})

/**
 * A timing function as a sheet writes it, its keyword or its function, a
 * Bézier's points to the thousandth.
 */
const curveOf = (easing: EasingFunction): string => {
  if (easing.type === 'cubic-bezier') {
    return `cubic-bezier(${[easing.x1, easing.y1, easing.x2, easing.y2].map(thousandth).join(', ')})`
  }
  return easing.type === 'steps' ? `steps(${easing.count})` : easing.type
}

/**
 * Every timing function a declaration eases along, whether the parser reads it
 * into a transition's or an animation's own fields, filling in the initial
 * `ease` where none is written, or leaves it in a token run, as a function
 * there or, in a transition or an animation, as a keyword, a fallback inside a
 * `var()` among them.
 */
const curvesIn = (setting: Declaration): string[] => {
  if (setting.property === 'transition-timing-function' || setting.property === 'animation-timing-function') {
    return setting.value.map(curveOf)
  }
  const timed = /^(?:animation|transition)/u.test(nameOf(setting))
  return [
    ...picked(setting.value, ({ timingFunction }) =>
      timingFunction === undefined ? undefined : curveOf(timingFunction as EasingFunction)),
    ...picked(tokensOf(setting), ({ name, type, value }) => {
      if (typeof name === 'string' && CURVED.has(name)) return `${name}()`
      return type === 'ident' && timed && typeof value === 'string' && EASINGS.has(value) ? value : undefined
    })
  ]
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
 * Whether a parsed value runs an animation for good at any depth, as the
 * iteration count the parser reads it into or as a token it leaves in a run.
 */
const loopsIn = (value: unknown): boolean => picked(value, ({ type, value: held }) =>
  type === 'infinite' || type === 'ident' && held === 'infinite' ? true : undefined).length > 0

/**
 * The name the parser files a declaration under, meaning a custom property's
 * own name, the property whose value it leaves as a token run, or the property
 * it parses.
 */
const nameOf = (setting: Declaration): string => {
  if (setting.property === 'custom') return setting.value.name
  return setting.property === 'unparsed' ? setting.value.propertyId.property : setting.property
}

/**
 * Every bare number a parsed value holds at any depth, in order, such as the
 * weight and the line height a shorthand sets, each to the thousandth, since
 * the parser holds `1.6` a hair over it in single precision.
 */
const numbersIn = (value: unknown): number[] => picked(value, ({ type, value: held }) =>
  type === 'number' && typeof held === 'number' ? thousandth(held) : undefined)

/**
 * Every node of a parsed value, at any depth, that `pick` names, as the name it
 * gives, where a node `pick` names is not searched further.
 */
const picked = <T>(value: unknown, pick: (node: Record<string, unknown>) => T | undefined): T[] => {
  if (Array.isArray(value)) return value.flatMap(item => picked(item, pick))
  if (typeof value !== 'object' || value === null) return []
  const named = pick(value as Record<string, unknown>)
  return named === undefined ? Object.values(value).flatMap(item => picked(item, pick)) : [named]
}

const readsOf = (tokens: TokenOrValue[]): string[] => varsIn(tokens).map(read => read.name.ident)

/**
 * A number to the thousandth, since the parser holds one a hair off in single
 * precision.
 */
const thousandth = (held: number): number => Math.round(held * 1000) / 1000

/**
 * The raw token run a declaration sets, which the parser keeps whole for a
 * custom property and for a value it leaves unparsed.
 */
const tokensOf = (setting: Declaration): TokenOrValue[] =>
  setting.property === 'custom' || setting.property === 'unparsed' ? setting.value.value : []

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
 * colors, its timing functions, the bare numbers it holds at any depth, a
 * percentage it sets, the bare number it sets, whether it runs an animation
 * for good, and every length, stroke width, time, curve, and color it writes
 * out rather than reads.
 */
export class Declared {
  readonly amount  : number | undefined
  readonly colors  : string[]
  readonly curves  : string[]
  readonly keyword : string | undefined
  readonly loops   : boolean
  readonly name    : string
  readonly numbers : number[]
  readonly percent : number | undefined
  readonly reads   : string[]
  readonly times   : string[]
  readonly unset   : boolean
  readonly values  : string[]

  private readonly vars : Variable[]

  constructor(setting: Declaration) {
    const shown  = (setting as { value?: { value?: { type: string, value: number } } }).value?.value
    this.amount  = amountOf(setting)
    this.colors  = colorsIn(setting.value)
    this.curves  = curvesIn(setting)
    this.keyword = keywordOf(setting)
    this.loops   = loopsIn(setting.value)
    this.name    = nameOf(setting)
    this.numbers = numbersIn(setting.value)
    this.percent = shown?.type === 'percentage' ? Math.round(shown.value * 10_000) / 100 : undefined
    this.vars    = varsIn(tokensOf(setting))
    this.reads   = this.vars.map(read => read.name.ident)
    this.times   = literalTimes(setting.value)
    this.unset   = leftUnset(setting)
    this.values  = typeof setting.value === 'string' ? [setting.value] : valuesIn(setting.value)
  }

  /**
   * Every length, stroke width, time, curve, and color the declaration writes
   * out rather than reads from a custom property, apart from a zero and a
   * color painting nothing, which need no declared value.
   */
  get literals(): string[] {
    return [...this.values.filter(value => LENGTH.test(value)), ...this.times]
      .filter(value => !ZERO.test(value))
      .concat(this.curves, this.colors.filter(color => !CLEAR.test(color)))
  }

  /**
   * Whether the declaration places or sizes a box, a length a widget works out
   * from what it lays out, what it measures, or what a reader sets, rather
   * than one a declared scale holds.
   */
  get places(): boolean {
    return PLACING.test(this.name)
  }

  /**
   * Each literal the declaration writes out, beside the property writing it.
   */
  get written(): string[] {
    return this.literals.map(literal => `${this.name}: ${literal}`)
  }

  /**
   * What each reading of the custom property `name` falls back on, as the
   * properties that fallback reads.
   */
  fallbacksOf(name: string): string[][] {
    return this.vars.filter(read => read.name.ident === name).map(read => readsOf(read.fallback ?? []))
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
