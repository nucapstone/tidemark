import { PAUSES }                                                             from '@tidemark/kit/drawing'
import { useMotion }                                                          from '@tidemark/kit/motion'
import { noop }                                                               from '@vueuse/core'
import { DOMWrapper, type VueWrapper, disableAutoUnmount, enableAutoUnmount } from '@vue/test-utils'
import type { DetachedWindowAPI }                                             from 'happy-dom'
import { onTestFinished, test as base, vi }                                   from 'vitest'
import { effectScope, nextTick }                                              from 'vue'

import { overfineIn } from './markup.ts'
import { OCTOBER }    from '../../../theme/components/layout/season.ts'

/**
 * Every coordinate a mounted widget writes past the places a drawing rounds to.
 */
export const overfineOn = (widget: VueWrapper): string[] => overfineIn(widget.html())

/**
 * The milliseconds between two frames of the stopped clock, the step at
 * which Vitest's fake timers fire a page's `requestAnimationFrame` callbacks.
 */
export const FRAME = 16

/**
 * Which frames a page fires: none, so a test hands each to the page through
 * `frames`, or the stopped clock's own, one every `FRAME` milliseconds as
 * `after` moves it on, with `performance.now()` moving in step, which a test of a drawing on
 * animation frames sets by extending `test` with `frame: 'clocked'`.
 */
type Frame = 'clocked' | 'never'

/**
 * An empty page at the site's root address on a stopped clock, in a window of
 * the default size, whose frames never fire unless `frame` says otherwise,
 * whose root carries no season and no style a test set on it, and whose reader
 * welcomes motion and has made no choice about the site's drawings, which every
 * component test starts from, so an address one test opens reaches no other.
 * Every component the test mounts is taken off the page once it ends, and its
 * reader welcomes motion again after that, so the next test in the file asks
 * its reduced-motion query under no setting an earlier test made.
 */
export const test = base.extend<{ frame: Frame, page: void }>({
  frame : 'never',
  page  : [async ({ frame, onTestFinished: finished }, use) => {
    document.body.replaceChildren()
    document.documentElement.removeAttribute(OCTOBER)
    document.documentElement.removeAttribute('style')
    window.history.replaceState(null, '', '/')
    browser().setViewport({ height: 768, width: 1024 })
    useMotion().choice.value = null
    vi.useFakeTimers()
    if (frame === 'never') vi.stubGlobal('requestAnimationFrame', vi.fn())
    finished(async () => {
      disableAutoUnmount()
      // Zag.js treats every press and focus as inside a menu until two frames after it removes a layer.
      if (frame === 'clocked') vi.advanceTimersByTime(2 * FRAME)
      // happy-dom sends a query's listener no change until the query matches, whatever it matched when added.
      await asking('no-preference')
      vi.useRealTimers()
    })
    // happy-dom, unlike a browser, leaves the rejection of a canceled animation's `finished` unhandled.
    vi.spyOn(Animation.prototype, 'cancel').mockImplementation(noop)
    enableAutoUnmount(finished)
    await use()
  }, { auto: true }]
})

/**
 * Sets the page's faces at `status` for the one test, as a set a listener
 * can wait on whose check passes once they have loaded, since happy-dom
 * carries no `document.fonts`, which every browser the site serves does.
 *
 * Returns:
 *   The promise the faces' `ready` resolves, already settled.
 */
export function facing(status: FontFaceSetLoadStatus = 'loaded'): Promise<FontFaceSet> {
  const ready = Promise.resolve({ status } as FontFaceSet)
  const fonts = Object.assign(new EventTarget(), { check: () => status === 'loaded', ready, status })
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
  onTestFinished(() => { Reflect.deleteProperty(document, 'fonts') })
  return ready
}

/**
 * Moves the stopped clock on, and waits for whatever it closes to leave the
 * page.
 */
export async function after(milliseconds: number): Promise<void> {
  vi.advanceTimersByTime(milliseconds)
  await nextTick()
}

/**
 * Runs the browser's clock for `seconds` at sixty frames a second, on a page
 * whose frames never fire of themselves, handing each frame to the callback
 * the page asked for last.
 */
export function frames(seconds: number): void {
  for (let at = 1; at <= seconds * 60; at += 1) {
    vi.mocked(requestAnimationFrame).mock.lastCall![0](at * 1000 / 60)
  }
}

/**
 * How many frames the page has asked the browser for, on a page whose frames
 * never fire of themselves.
 */
export const asked = (): number => vi.mocked(requestAnimationFrame).mock.calls.length

/**
 * Sets whether the reader prefers reduced motion, and waits for the page to
 * answer.
 *
 * Args:
 *   wanted: What the reader's own setting says.
 */
export async function asking(wanted: 'no-preference' | 'reduce'): Promise<void> {
  browser().settings.device.prefersReducedMotion = wanted
  // happy-dom reads a media query again only when the window resizes.
  window.dispatchEvent(new Event('resize'))
  await nextTick()
}

/**
 * Stands the page on a device whose pointer only touches, or on one that
 * hovers where `touches` says not, as the `(hover: none)` query a widget asks
 * reads it.
 */
export function touching(touches = true): void {
  const matching = window.matchMedia.bind(window)
  vi.spyOn(window, 'matchMedia').mockImplementation(query => {
    const list = matching(query)
    return query === '(hover: none)' ? Object.defineProperty(list, 'matches', { value: touches }) : list
  })
}

/**
 * Moves the keyboard's focus onto what `selector` finds on the page, or off
 * whatever holds it where none is given, and waits for the page to answer.
 */
export async function focusing(selector?: string): Promise<void> {
  const found = selector ? document.querySelector<HTMLElement>(selector) : null
  if (found) found.focus()
  else (document.activeElement as HTMLElement | null)?.blur()
  await nextTick()
}

/**
 * A pointer of `kind` crossing onto what `selector` finds on the page, then
 * waiting as long as a key waits to settle on the tile it reaches.
 */
export async function pointing(selector: string, kind = 'mouse'): Promise<void> {
  await new DOMWrapper(document.querySelector(selector)!).trigger('pointerover', { pointerType: kind })
  await after(PAUSES.tile)
}

/**
 * Moves a mouse to `at` in the drawing units of `drawing`, laid out on the
 * page at the size its view box names, as a reader pointing across a chart,
 * and waits for the page to answer.
 */
export async function pointingAt(drawing: Element, [x, y]: readonly [number, number]): Promise<void> {
  const [, , width, height] = drawing.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number]
  vi.spyOn(drawing, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height, width, x: 0, y: 0 }))
  Object.defineProperty(drawing, 'viewBox', { configurable: true, value: { baseVal: { height, width } } })
  drawing.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse' }))
  await nextTick()
}

/**
 * Holds the site's moving drawings, or plays them again, as the switch in the
 * bar does, and waits for the page to answer.
 *
 * Args:
 *   held: Whether the drawings hold rather than play.
 */
export async function holding(held = true): Promise<void> {
  useMotion().choice.value = held ? 'paused' : 'playing'
  await nextTick()
}

/**
 * What `build` makes, built in a scope of its own as a component's setup
 * builds it, so its clock, its watchers, and its computed values run outside
 * any component, and stopped once the test ends, as a component taken off the
 * page stops its own.
 */
export function scoped<Made>(build: () => Made): Made {
  const scope = effectScope()
  onTestFinished(() => { scope.stop() })
  return scope.run(build)!
}

/**
 * The browser the page runs in, whose window and settings a test sets as a
 * reader's system would.
 */
export const browser = (): DetachedWindowAPI =>
  (window as unknown as { happyDOM: DetachedWindowAPI }).happyDOM

/**
 * A click at `at` as a pointer of `kind` sends it, or, where no kind is given,
 * a plain mouse event naming no pointer, as Safari before 18.2 sends a tap's.
 */
export const clicked = (at: MouseEventInit, kind?: string): MouseEvent =>
  kind ? new PointerEvent('click', { ...at, pointerType: kind }) : new MouseEvent('click', at)

/**
 * Measures every path a drawing lays as a browser would, since happy-dom
 * measures none, each path `step` long for every command its line runs
 * through and each point along it standing as far across as it is along.
 *
 * Args:
 *   step: How long each command of a path's line runs.
 */
export function measuring(step = 10): void {
  vi.spyOn(SVGGeometryElement.prototype, 'getTotalLength')
    .mockImplementation(function measured(this: Element) {
      return (this.getAttribute('d')?.match(/[A-Z]/gu)?.length ?? 1) * step
    })
  vi.spyOn(SVGGeometryElement.prototype, 'getPointAtLength').mockImplementation(along =>
    DOMPoint.fromPoint({ x: along, y: along / 2 }))
}

/**
 * Holds every observer a component asks to be told how much of an element is
 * on the screen, until it disconnects, and hands back what tells each of them
 * `entries`, once the page has set its observers up, and waits for the page
 * to answer, since happy-dom tells no observer anything.
 */
export function observing(): (entries: readonly Partial<IntersectionObserverEntry>[]) => Promise<void> {
  const watching = new Set<IntersectionObserverCallback>()
  vi.stubGlobal('IntersectionObserver', class {
    readonly #told: IntersectionObserverCallback
    constructor(told: IntersectionObserverCallback) { this.#told = told; watching.add(told) }
    disconnect(): void { watching.delete(this.#told) }
    observe(): void {}
  })
  return async entries => {
    await nextTick()
    for (const told of watching) told(entries as IntersectionObserverEntry[], {} as IntersectionObserver)
    await nextTick()
  }
}

/**
 * Tells every observer a component sets up whether an element has come onto
 * the screen or gone off it, as `observing` does.
 */
export function seeing(): (shown: boolean) => Promise<void> {
  const tell = observing()
  return shown => tell([{ isIntersecting: shown, time: 0 }])
}

/**
 * Holds every element a component asks to be told the size of, and hands
 * back what lays each of them out `width` wide and waits for the page to
 * answer, since happy-dom lays out nothing and tells no observer anything.
 */
export function resizing(): (width: number) => Promise<void> {
  const observed: [ResizeObserverCallback, Element[]][] = []
  vi.stubGlobal('ResizeObserver', vi.fn(function observer(told: ResizeObserverCallback) {
    const elements: Element[] = []
    observed.push([told, elements])
    return {
      disconnect : vi.fn<() => void>(),
      observe    : (element: Element) => { elements.push(element) },
      unobserve  : vi.fn<() => void>()
    }
  }))
  return async width => {
    // An observer is made once the page has drawn, after the tick that mounts the component.
    await nextTick()
    for (const [told, elements] of observed.filter(([, watched]) => watched.length > 0)) {
      told(elements.map(target => ({
        borderBoxSize  : [{ blockSize: 0, inlineSize: width }],
        contentBoxSize : [{ blockSize: 0, inlineSize: width }],
        contentRect    : { height: 0, width },
        target         : target
      })) as unknown as ResizeObserverEntry[], {} as ResizeObserver)
    }
    await nextTick()
  }
}
