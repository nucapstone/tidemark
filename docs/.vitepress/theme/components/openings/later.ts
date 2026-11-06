import { type VNode, defineAsyncComponent, defineComponent } from 'vue'

/**
 * A drawing a function draws, loaded as a chunk of its own on the first page
 * that sets it, and set as a component, so the attributes the figure gives it,
 * `data-visual` among them, land on the root it draws, whereas a function set
 * as a component takes only a class, a style, and its listeners, and the words
 * of the section it wraps reach it as its default slot.
 *
 * Args:
 *   load : Imports the module holding the drawing and returns the function
 *     drawing it.
 */
export const drawnLater = (load: () => Promise<(words?: () => VNode[]) => VNode>) =>
  defineAsyncComponent(async () => {
    const draw = await load()
    return defineComponent((_props, { slots }) => () => draw(slots.default))
  })
