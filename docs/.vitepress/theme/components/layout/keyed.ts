import { defaultDocument, useEventListener } from '@vueuse/core'

/**
 * Marks the element `:focus-visible` matches, and each element holding it, with
 * `data-keyed` naming the focused element's classes, so a sheet styles a holder
 * for the focus the keyboard draws and not for a click's.
 */
export function useKeyed(): void {
  let marked: Element[] = []
  useEventListener(defaultDocument, ['focusin', 'focusout', 'keydown', 'keyup'], () => {
    const focused = document.activeElement
    const keyed = focused?.matches(':focus-visible') ? focused : null
    if (keyed === (marked[0] ?? null)) return
    for (const each of marked) each.removeAttribute('data-keyed')
    marked = []
    for (let at = keyed; at; at = at.parentElement) {
      at.setAttribute('data-keyed', keyed!.getAttribute('class') ?? '')
      marked.push(at)
    }
  })
}
