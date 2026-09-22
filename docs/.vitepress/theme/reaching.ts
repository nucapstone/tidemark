/**
 * The mark a pointer or a focus fell inside, which carries what the drawing
 * wrote on it. The cast is written once here, because an event target is typed
 * as an `EventTarget` and carries no `closest` until it is read as an element.
 *
 * Args:
 *   from   : Where the pointer or the focus landed.
 *   marked : The data attribute the drawing wrote the mark's own name under.
 */
export const reaching = (from: EventTarget | null, marked: string): HTMLElement | null =>
  ((from as HTMLElement | null)?.closest?.(`[data-${marked}]`) as HTMLElement | null) ?? null
