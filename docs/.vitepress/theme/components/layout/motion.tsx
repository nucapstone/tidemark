import { Switch }          from '@tidemark/kit/controls'
import * as svg            from '@tidemark/kit/drawing'
import { useMotion }       from '@tidemark/kit/motion'
import { useMounted }      from '@vueuse/core'
import { tv }              from 'tailwind-variants/lite'
import { defineComponent } from 'vue'

/**
 * The switch's parts, which take the default theme's own switch's measures, so
 * it and the scheme switch beside it read as a pair: a seat standing the
 * switch as far from whatever comes before it as the default theme keeps on
 * either side of the scheme switch, the gap inside the seat's own box, which
 * is what the default theme's bar measures each piece by as it folds them into
 * its menu, a track under a hairline edge whose edge takes the link's blue
 * under the pointer, and a thumb standing a hairline in, which stands at the
 * track's far end in the link's blue while the drawings play, as the scheme
 * switch's does on the dark scheme. The thumb draws a swell while the drawings
 * play and a level line while they hold, the one not shown faded out.
 */
const PARTS = tv({
  slots: {
    base   : 'flex pl-16',
    glyph  : 'block size-12 fill-none stroke-current stroke-1.6',
    level  : 'in-on:opacity-0 motion-safe:transition-opacity',
    switch : 'group/motion',
    swell  : 'not-in-on:opacity-0 motion-safe:transition-opacity',

    control: [
      'h-22 w-40 rounded-11 border border-vp-border bg-vp-switch group-hover/motion:border-link',
      'motion-safe:transition-colors motion-safe:duration-hover'
    ],

    thumb: [
      'top-1 left-1 grid size-18 place-items-center rounded-pill bg-vp-inverse text-quiet shadow-vp-1 dark:text-ink',
      'on:translate-x-18 on:text-link'
    ]
  }
})()

/**
 * What the switch's thumb draws, a swell and a level line laid one over the
 * other, so the thumb shows whichever the switch stands at.
 */
const GLYPH = svg.root([0, 0, 12, 12], { 'class': PARTS.glyph(), 'stroke-linecap': 'round' }, [
  svg.el('path', { class: PARTS.swell(), d: 'M1.2 6.6 Q2.8 3.6 4.4 6.2 T7.6 6.2 T10.8 5.6' }),
  svg.el('path', { class: PARTS.level(), d: svg.level(6, 1.6, 10.4) })
])

/**
 * The switch in the bar beside the scheme switch that plays the site's moving
 * drawings or holds them where they stand, named for a screen reader as the
 * drawings it turns, on while they play, with what a press does as its hint.
 * The page is drawn with the drawings playing, and the switch takes the
 * reader's own state once it is mounted, so the page the server renders and
 * the page the browser hydrates match.
 */
export const MotionSwitch = defineComponent({
  name: 'MotionSwitch',

  setup() {
    const { paused, toggle } = useMotion()
    const mounted            = useMounted()
    const dressed            = { control: PARTS.control(), thumb: PARTS.thumb() }
    return () => {
      const held = mounted.value && paused.value
      return (
        <div class={PARTS.base()}>
          <Switch
            aria-label='Moving drawings'
            class={PARTS.switch()}
            dressed={dressed}
            on={!held}
            onUpdate:on={toggle}
            title={held ? 'Play the moving drawings' : 'Pause the moving drawings'}
          >
            {{ thumb: () => <span innerHTML={GLYPH} /> }}
          </Switch>
        </div>
      )
    }
  }
})
