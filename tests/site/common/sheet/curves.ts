import type { Declaration, EasingFunction } from 'lightningcss'

import { nameOf, picked, thousandth, tokensOf } from './parsed.ts'

/**
 * Each function a timing function is written as.
 */
export const CURVED = new Set(['cubic-bezier', 'linear', 'steps'])
/**
 * Each keyword a timing function is written as.
 */
export const EASINGS = new Set(['ease', 'ease-in', 'ease-in-out', 'ease-out', 'linear', 'step-end', 'step-start'])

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
export const curvesIn = (setting: Declaration): string[] => {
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
