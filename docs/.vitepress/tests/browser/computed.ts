import type { Page } from '@playwright/test'

/**
 * One element of a page and its two pseudo-elements, as the place it stands in
 * the tree, what it carries beyond its class and its style, and a digest of
 * every property the browser computes for it.
 */
export interface Read {
  hash  : string
  place : string
  shape : string
}

/**
 * Every property the browser computes for each element read, under the place
 * the element stands in.
 */
type Styles = Record<string, Record<string, string>>

/**
 * Reads every element of the page the browser shows, each named by its tag and
 * its place among its siblings down from the root. A property is read as the
 * browser computes it, except that a box shadow drops each transparent layer
 * with no offset, blur, or spread, which draws nothing, and an element's `auto`
 * margin reads as `auto` rather than as a length, since Chromium reads one as
 * 0px once a box placed out of the flow inside the element moves, until the
 * element's parent lays it out again. The walk runs inside the page, so it
 * carries every helper it calls.
 *
 * Args:
 *   only : The places to read every property of, by name, where the page's
 *     digests are already known to differ, rather than reading every element.
 */
async function walk(only: readonly string[] | null): Promise<[string, string, string][] | Styles> {
  const names    = [...getComputedStyle(document.documentElement)].filter(name => !name.startsWith('--'))
  const empty    = /^rgba\(0, 0, 0, 0\) 0px 0px(?: 0px){0,2}$/u
  const hashed   = /\.[\w-]{8}(?=\.\w+$)/u
  const margin   = /^margin-/u
  const shadowed = (value: string): string => value.split(/,(?![^(]*\))/u)
    .map(layer => layer.trim())
    .filter(layer => !empty.test(layer))
    .join(', ') || 'none'
  const valued   = (style: CSSStyleDeclaration, typed: StylePropertyMapReadOnly | null, name: string): string => {
    if (name === 'box-shadow') return shadowed(style.getPropertyValue(name))
    if (margin.test(name) && typed?.get(name)?.toString() === 'auto') return 'auto'
    return style.getPropertyValue(name)
  }
  const styles   = (element: Element): Record<string, string> => Object.fromEntries(
    ['', '::before', '::after'].flatMap(pseudo => {
      const style = getComputedStyle(element, pseudo || null)
      const typed = pseudo ? null : element.computedStyleMap()
      const drawn = !pseudo || style.content !== 'none'
      return drawn ? names.map(name => [`${pseudo}${name}`, valued(style, typed, name)]) : []
    })
  )
  const shapeOf  = (element: Element): string => [
    element.tagName,
    ...[...element.attributes].filter(one => one.name !== 'class' && one.name !== 'style')
      .map(one => `${one.name}=${one.value.replace(hashed, '')}`).toSorted(),
    ...[...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE)
      .map(node => node.textContent?.trim()).filter(Boolean)
  ].join('|')
  const reads: [string, string, string][] = []
  const full: Styles                      = {}
  const visit = (element: Element, place: string): void => {
    if (only === null) reads.push([place, shapeOf(element), JSON.stringify(styles(element))])
    else if (only.includes(place)) full[place] = styles(element)
    for (const [index, child] of [...element.children].entries()) {
      if (child.tagName !== 'HEAD') visit(child, `${place}>${child.tagName}${index}`)
    }
  }
  visit(document.documentElement, 'HTML')
  if (only !== null) return full
  return await Promise.all(reads.map(async ([place, shape, computed]) => {
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(computed))
    return [place, shape, new Uint8Array(digest).toBase64()] as [string, string, string]
  }))
}

/**
 * Opens `address` once its fonts have loaded, its network has gone quiet, and
 * two frames have drawn, so every component has laid itself out.
 */
export async function opened(page: Page, address: string): Promise<void> {
  await page.goto(address, { waitUntil: 'networkidle' })
  await page.evaluate(async () => { await document.fonts.ready })
  await settled(page)
}

/**
 * The place the first element `selector` matches stands in, named as a read
 * names it, or nothing where the page carries no such element.
 */
export async function placeOf(page: Page, selector: string): Promise<string | null> {
  return await page.evaluate(found => {
    let element = document.querySelector(found)
    if (element === null) return null
    const steps: string[] = []
    for (let parent = element.parentElement; parent !== null; parent = element.parentElement) {
      steps.unshift(`${element.tagName}${[...parent.children].indexOf(element)}`)
      element = parent
    }
    return ['HTML', ...steps].join('>')
  }, selector)
}

/**
 * Reads every element of the open page.
 */
export async function readsOf(page: Page): Promise<Read[]> {
  const read = await page.evaluate(walk, null) as [string, string, string][]
  return read.map(([place, shape, hash]) => ({ hash, place, shape }))
}

/**
 * The selector finding the element that stands at `place`, which resolves to
 * the same element on any page carrying the markup `place` was read from.
 */
export function selectorOf(place: string): string {
  const steps = place.split('>')
    .slice(1)
    .map(step => `:nth-child(${Number(/\d+$/u.exec(step)![0]) + 1})`)
  return ['html', ...steps].join(' > ')
}

/**
 * Waits until the page has drawn two more frames, so whatever a reader last
 * did has laid itself out.
 */
export async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise(drawn => {
      requestAnimationFrame(() => requestAnimationFrame(drawn))
    })
  })
}

/**
 * Reads every property of each element of the open page at `places`.
 */
export const stylesAt = async (page: Page, places: readonly string[]): Promise<Styles> =>
  await page.evaluate(walk, places) as Styles
