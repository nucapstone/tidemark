import type { VNode } from 'vue'

import { ICONED, LIGHTS } from '../../lib/shared/gauges/lanes/icons.ts'
import type { Icon }      from '../../lib/shared/gauges/lanes/steps.ts'

/**
 * The classes a widget sizes and inks an icon of the fetch's lanes through,
 * one for the icon and one for a server's lights.
 */
export interface Glyphed {
  icon   : string
  lights : string
}

/**
 * An icon of the fetch's lanes drawn inline beside the words it heads, in
 * round strokes, with a server's lights where it carries them, under the
 * classes a widget sizes and inks it through.
 *
 * Args:
 *   d       : The line the icon is drawn in.
 *   classes : The classes of the icon and of its lights.
 *   lit     : Whether the icon is a server carrying its lights.
 */
export const glyph = (d: string, classes: Glyphed, lit = false): VNode => (
  <svg aria-hidden='true' class={classes.icon} stroke-linecap='round' stroke-linejoin='round' viewBox='-8 -8 16 16'>
    <path d={d} />
    {lit ? <path class={classes.lights} d={LIGHTS} /> : null}
  </svg>
)

/**
 * The icon of the fetch's lanes named `icon` drawn inline, a server with its
 * lights, under the classes a widget sizes and inks it through.
 *
 * Args:
 *   icon    : Which of the lanes' icons to draw.
 *   classes : The classes of the icon and of its lights.
 */
export const iconed = (icon: Icon, classes: Glyphed): VNode => glyph(ICONED[icon], classes, icon === 'server')
