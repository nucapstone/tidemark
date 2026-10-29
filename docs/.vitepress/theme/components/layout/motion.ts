import { Switch }             from '@tidemark/kit/controls'
import * as svg               from '@tidemark/kit/drawing'
import { useMotion }          from '@tidemark/kit/motion'
import { useMounted }         from '@vueuse/core'
import { defineComponent, h } from 'vue'

/**
 * What the switch's thumb draws, a swell while the drawings play and a level
 * line while they hold, the two laid one over the other so the sheet shows
 * whichever the switch stands at.
 */
const GLYPH = svg.root([0, 0, 12, 12], { class: 'tm-motion-glyph' }, [
  svg.el('path', { class: 'tm-motion-swell', d: 'M1.2 6.6 Q2.8 3.6 4.4 6.2 T7.6 6.2 T10.8 5.6' }),
  svg.el('path', { class: 'tm-motion-level', d: svg.level(6, 1.6, 10.4) })
])

/**
 * The switch in the bar beside the scheme switch that plays the site's moving
 * drawings or holds them where they stand, named for a screen reader as the
 * drawings it turns, on while they play, with what a press does as its hint,
 * and standing in a seat that holds the gap before it, where the bar's sheet
 * sets its track and its thumb to the scheme switch's measures. The page is drawn with
 * the drawings playing, and the switch takes the reader's own state once it is
 * mounted, so the page the server renders and the page the browser hydrates
 * match.
 */
export const MotionSwitch = defineComponent({
  name: 'MotionSwitch',

  setup() {
    const { paused, toggle } = useMotion()
    const mounted            = useMounted()
    return () => {
      const held = mounted.value && paused.value
      return h('div', { class: 'tm-motion' }, [h(Switch, {
        'aria-label'  : 'Moving drawings',
        'bare'        : true,
        'on'          : !held,
        'onUpdate:on' : toggle,
        'title'       : held ? 'Play the moving drawings' : 'Pause the moving drawings'
      }, { thumb: () => h('span', { innerHTML: GLYPH }) })])
    }
  }
})
