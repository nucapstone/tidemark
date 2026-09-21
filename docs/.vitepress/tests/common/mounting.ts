import { test as base, vi }    from 'vitest'
import { type VNode, isVNode } from 'vue'

/** What a render returns, since a component with no instance is driven through its setup. */
export type Rendered = VNode & { children: unknown[], props: Record<string, unknown> }

/**
 * Drives a component the way Vue would, with no instance behind it, handing
 * back a fresh render on demand beside a way to fire one of its handlers.
 *
 * Args:
 *   component : The component under test.
 *   props     : What Vue would pass it.
 *   context   : The slots and emitters Vue would pass beside them.
 */
export function mounted<P, C>(
  component : { setup?: unknown },
  props     : P,
  context   : C
): { draw: () => Rendered, fire: (name: string, given?: unknown) => void } {
  const render = (component.setup as (props: P, context: C) => () => Rendered)(props, context)
  return {
    draw : render,
    fire : (name, given: unknown = {}) => {
      (render().props[name] as (event: unknown) => void)(given)
    }
  }
}

/** Everything a render put on the page, flattened, so a node is found wherever it sits. */
export function through(node: unknown, found: Rendered[] = []): Rendered[] {
  if (Array.isArray(node)) for (const child of node) through(child, found)
  else if (isVNode(node)) {
    found.push(node as Rendered)
    through((node as Rendered).children, found)
  }
  return found
}

/**
 * A stopped clock and a frame that never fires, which every component test
 * needs and no plain runtime provides. It runs on its own, so a test names it
 * only when it wants to drive a frame itself.
 */
export const test = base.extend<{ clock: void }>({
  clock: [async ({ onTestFinished }, use) => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', vi.fn())
    onTestFinished(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })
    await use()
  }, { auto: true }]
})
