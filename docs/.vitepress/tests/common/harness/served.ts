import { type Component, h } from 'vue'
import { renderToString }    from 'vue/server-renderer'

import { flatOpacitiesIn } from '../sheet/opacities.ts'
import { overfineIn }      from './markup.ts'

/**
 * Each coordinate `widget` writes finer than a drawing rounds to and each flat
 * opacity it writes off a declared step, as the server renders it.
 */
export async function offScaleIn(widget: Component): Promise<string[]> {
  const markup = await renderToString(h(widget))
  return [...overfineIn(markup), ...flatOpacitiesIn(markup)]
}
