import { Switch }                from '@tidemark/kit/controls'
import { useDriven, useSettled } from '@tidemark/kit/motion'
import { tv }                    from 'tailwind-variants/lite'
import { type Ref, type VNode, computed, defineComponent, ref, watch } from 'vue'

import { ticking }             from '../../../lib/shared/drawing/frames.ts'
import * as datums             from '../../../lib/shared/network/datums.ts'
import { figureOf, useFigure } from '../../shared/cards.tsx'
import { LOOK, sketched }      from '../../shared/drawn.tsx'
import { STATION }             from '../../shared/picks.ts'
import * as sum                from './sum.tsx'

/**
 * The figure's parts: the switch and the play chip over the key on a phone
 * and a tablet, all of them in one row on a desktop, each mark of the key
 * beside its name in small capitals.
 */
const PARTS = tv({
  slots: {
    controls : 'flex flex-wrap items-center gap-x-24 gap-y-12',
    head     : 'grid min-w-0 gap-12',
    item     : 'm-0 flex items-center gap-6 caps text-quiet',
    key      : 'm-0 flex list-none flex-wrap gap-x-16 gap-y-6 p-0',
    plate    : 'p-14',
    words    : 'text-15/1.4 text-ink'
  },

  variants: {
    tier: {
      mid    : {},
      narrow : { controls: 'grid justify-items-start' },
      wide   : { head: 'flex flex-wrap items-center justify-between gap-x-32 gap-y-12' }
    }
  }
})()
/**
 * How long the forecast takes to settle on its new zero once the switch moves,
 * in milliseconds, and the hours of tide each second of play runs, a lunar day
 * in eight seconds.
 */
const PLAY = { ease: 900, rate: datums.LUNAR / 8 } as const
/**
 * The water's path, which the forecast's beads follow and the gauge's line
 * draws, in a key's 20 units.
 */
const WAVE = 'M1 12C5 6 9 6 10 10S15 14 19 8'

/**
 * The switch taking the gap off and the chip playing or pausing the tide,
 * over the key, or beside it on a desktop.
 */
const headOf = (tier: sum.Tier, off: Ref<boolean>, playing: Ref<boolean>): VNode => (
  <div class={PARTS.head({ tier })}>
    <div class={PARTS.controls({ tier })}>
      <Switch on={off.value} onUpdate:on={(now: boolean) => { off.value = now }}>
        <span class={PARTS.words()}>Take the gap off</span>
      </Switch>
      <button aria-pressed={!playing.value} class={LOOK.press()} onClick={() => { playing.value = !playing.value }}
        type='button'>
        {playing.value ? 'Pause' : 'Play'}
      </button>
    </div>
    <ul aria-label='What each mark stands for' class={PARTS.key()}>
      {keyOf().map(one => <li class={PARTS.item()}>{sketched([one.mark])}<span>{one.name}</span></li>)}
    </ul>
  </div>
)

/**
 * Each mark the drawing sets beside the name the key gives it.
 */
const keyOf = (): { mark: VNode, name: string }[] => [
  {
    mark : <path class='pen-apricot-shown stroke-2.5' d={WAVE} stroke-dasharray='0.1 4.5' stroke-linecap='round' />,
    name : 'Forecast'
  },
  { mark: <path class='pen-toronto-deep stroke-2.5 dark:pen-toronto-mid' d={WAVE} />, name: 'Gauge' },
  { mark: <path class='pen-cashmere-shown stroke-2.5' d='M1 10H19' />, name: 'MLLW' },
  { mark: <path class='pen-cashmere-shown stroke-2 dash-datum' d='M1 10H19' />, name: 'NAVD 88' }
]

/**
 * Every table's offset and the highest and lowest water of its year, folded
 * beneath the figure.
 */
const table = (): VNode[] => [
  <table>
    <thead>
      <tr>
        {['Station', 'MLLW below NAVD 88', 'Highest tide, NAVD 88', 'Lowest tide, NAVD 88'].map(head => <th>{head}</th>)}
      </tr>
    </thead>
    <tbody>
      {datums.seasOf().map(sea => (
        <tr>
          <td>{sea.label}</td>
          <td>{sum.meters(sea.below)}</td>
          <td>{sum.meters(sea.high, true)}</td>
          <td>{sum.meters(sea.low, true)}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * The two datums at the table nearest the gauge the page's filter picks, as
 * the tide over its lunar days with the forecast's beads standing the gap
 * above the gauge's water, and the sum beside it: the forecast's height as one
 * bar beside one column of the gap under the gauge's height, the switch taking
 * the gap off and setting the forecast on NAVD 88 level with the column. The
 * tide plays from the mount while the site's drawings play and the figure
 * stands on the screen, until a reader pauses it.
 */
export const TwoDatums = defineComponent({
  name: 'TwoDatums',

  setup() {
    const held    = useFigure()
    const sea     = computed(() => datums.seaFor(STATION.value))
    const off     = ref(false)
    const lift    = useSettled(() => off.value ? 0 : sea.value.below, () => true, PLAY.ease)
    const hour    = ref(datums.restOf(sea.value))
    const playing = ref(true)
    const driven  = ref(false)
    const loop    = ticking(seconds => { hour.value += seconds * PLAY.rate })
    useDriven(() => ({ start: () => { driven.value = true }, stop: () => { driven.value = false } }), held.box)
    watch(() => driven.value && playing.value, now => now ? loop.start() : loop.stop())
    watch(sea, to => { hour.value = datums.restOf(to) })
    return () => {
      const across = Math.max(held.width(), sum.FITS.least)
      const tier   = sum.tierOf(across)
      const plate  = (
        <div class={[LOOK.chart(), PARTS.plate()]}>
          {sum.drawingOf(sea.value, hour.value, lift.value, tier, across)}
        </div>
      )
      return figureOf(held, 'two-datums', [headOf(tier, off, playing), plate], table)
    }
  }
})
