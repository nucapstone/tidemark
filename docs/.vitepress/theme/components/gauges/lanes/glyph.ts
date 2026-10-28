import { type VNode, h } from 'vue'

import { ICONED, LIGHTS } from '../../../../lib/shared/gauges/lanes/icons.ts'
import type { Icon }      from '../../../../lib/shared/gauges/lanes/steps.ts'

/**
 * An icon of the fetch's lanes drawn inline beside the words it heads, with a
 * server's lights where it carries them, under the classes a widget's sheet
 * names it and its lights by.
 *
 * Args:
 *   d     : The line the icon is drawn in.
 *   lit   : Whether the icon is a server carrying its lights.
 *   named : What the classes of the icon and of its lights open with.
 */
export const glyph = (d: string, lit = false, named = 'tm-lanes'): VNode => h('svg', {
  'aria-hidden' : 'true',
  'class'       : `${named}-glyph`,
  'viewBox'     : '-8 -8 16 16'
}, [h('path', { d }), lit ? h('path', { class: `${named}-lights`, d: LIGHTS }) : null])

/**
 * The icon of the fetch's lanes named `icon` drawn inline, a server with its
 * lights, under the classes a widget's sheet names it and its lights by.
 *
 * Args:
 *   icon  : Which of the lanes' icons to draw.
 *   named : What the classes of the icon and of its lights open with.
 */
export const iconed = (icon: Icon, named = 'tm-lanes'): VNode => glyph(ICONED[icon], icon === 'server', named)
