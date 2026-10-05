/**
 * The mark a pointer or a focus fell inside, which carries what the drawing
 * wrote on it. An event target is typed as an `EventTarget`, which carries no
 * `closest` until it is known to be an element.
 *
 * Args:
 *   from   : Where the pointer or the focus landed.
 *   marked : The data attribute the drawing wrote the mark's own name under.
 */
export const reaching = (from: EventTarget | null, marked: string): HTMLElement | null =>
  from instanceof Element ? from.closest<HTMLElement>(`[data-${marked}]`) : null

/**
 * Whether a finger rather than a mouse or a pen made a pointer event, counting
 * every click that carries no pointer type as one, since Safari before 18.2
 * sends a tap's click, like a mouse's, as a plain mouse event.
 */
export const touching = (event: MouseEvent): boolean =>
  !('pointerType' in event) || event.pointerType === 'touch'
