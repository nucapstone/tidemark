import type { Directive } from 'vue'

import { coded } from '../../lib/shared/common/coded.ts'

/**
 * What an element sets into itself, where `readings` run from the longest form
 * to the shortest, `marks` names the words to mark in whichever it sets, and
 * `last` keeps the shortest where none fits whole rather than leaving the
 * element empty.
 */
export interface Fitting {
  readings : readonly string[]
  last?    : boolean
  marks?   : readonly string[]
}

type Fitted = HTMLElement & { fitting?: Fitting }

const WATCHING = new WeakMap<HTMLElement, ResizeObserver>()
/**
 * Fits the readings it is given into the element it sits on as the element
 * mounts, as the readings change, and as the element's width changes, so a
 * row or a foot never cuts its words off. The element carries no children of
 * its own for Vue to patch, since the directive writes them.
 */
export const vFit: Directive<Fitted, Fitting> = {
  mounted(element, { value }) {
    element.fitting = value
    fit(element)
    const watching = new ResizeObserver(() => fit(element))
    watching.observe(element)
    WATCHING.set(element, watching)
  },

  unmounted(element) {
    WATCHING.get(element)?.disconnect()
  },

  updated(element, { value }) {
    element.fitting = value
    fit(element)
  }
}

/**
 * Sets the longest of the element's readings that fits whole, or the
 * shortest where it keeps the last and none fits, or nothing.
 */
function fit(element: Fitted): void {
  const { last = false, marks = [], readings } = element.fitting!
  for (const reading of readings) {
    set(element, reading, marks)
    if (fits(element)) return
  }
  set(element, last ? readings.at(-1) ?? '' : '', marks)
}

/**
 * Whether the words set in `element` sit inside its own box, across and down,
 * which an element with no box yet, before the page lays it out, always does.
 */
const fits = (element: HTMLElement): boolean =>
  element.scrollWidth <= element.clientWidth + 0.5 && element.scrollHeight <= element.clientHeight + 0.5

/**
 * Sets `text` into `element`, each backticked span as code and each word of
 * `marks` inside a mark.
 */
function set(element: HTMLElement, text: string, marks: readonly string[]): void {
  const words = marks.filter(Boolean).map(mark => mark.replaceAll(/[$()*+.?[\\\]^{|}]/gu, '\\$&'))
  const found = words.length > 0 ? new RegExp(`(${words.join('|')})`, 'iu') : null
  element.replaceChildren(...coded(text).flatMap(({ code, text: part }) => {
    if (code) return [Object.assign(document.createElement('code'), { textContent: part })]
    return (found ? part.split(found) : [part]).map((piece, at) => at % 2 === 1
      ? Object.assign(document.createElement('mark'), { textContent: piece })
      : document.createTextNode(piece))
  }))
}
