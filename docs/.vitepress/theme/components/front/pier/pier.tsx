import { percent }                                           from '@tidemark/kit/drawing'
import { useMotion }                                         from '@tidemark/kit/motion'
import { useMounted, usePreferredReducedMotion }             from '@vueuse/core'
import { type VNode, computed, defineComponent, ref, useId } from 'vue'

import { centimeters, figure }              from '../../../../lib/shared/common/lengths.ts'
import { type Layout, type Tier, layoutOf } from '../../../../lib/shared/front/pier/layout.ts'
import * as pier                            from '../../../../lib/shared/front/pier/passes.ts'
import { useSelection }                     from '../../../../lib/shared/front/pier/selection.ts'
import { useColumn }                        from '../../../shared/drawn.tsx'
import { stageOf }                          from './stage.tsx'

const BARS = [
  'motion-safe:animate-pier-bar-0', 'motion-safe:animate-pier-bar-1',
  'motion-safe:animate-pier-bar-2', 'motion-safe:animate-pier-bar-3'
]
const NAME   = `${pier.OVERALL.label} · NOAA ${pier.OVERALL.station.split('_')[1]}`
const OFFSET = centimeters(pier.OVERALL.median, { signed: true })
const SUM    = `${pier.PLACED.length} passes · NAVD 88 · SWOT above NOAA`

/**
 * The band's median ends the fill. Its deviation has a short bracket
 * across that end, distinct from the tall mark common to all four bars.
 */
function meterOf({ count, mad, median, ...edges }: pier.Band, narrow: boolean): VNode[] {
  const low  = pier.alongBar(median - mad)
  const high = pier.alongBar(median + mad)
  return [
    <span class='flex flex-wrap items-baseline justify-between gap-4'>
      <span>{pier.bandNamed(edges)}</span>
      <span class={['font-600 text-apricot-text', narrow ? 'text-10.5' : 'text-12.5']}>{centimeters(median, { signed: true })}</span>
    </span>,
    <span aria-hidden='true' class='relative flex h-13 items-center'>
      <span class='relative h-5 w-full rounded-full bg-toronto-shown/22'>
        <span class='absolute inset-y-0 left-0 rounded-full pier-track opacity-75' style={{ width: percent(pier.alongBar(median)) }} />
        <span class='absolute top-1/2 pier-mad bg-ink/80' style={{ left: percent(low), width: percent(high - low) }} />
      </span>
      <span class='absolute inset-y-0 pier-spine rounded-1 bg-apricot-text' style={{ left: percent(pier.alongBar(pier.OVERALL.median)) }} />
    </span>,
    <span class='flex flex-wrap justify-between gap-4 text-pier-murmur'>
      <span>{count} passes</span>
      <span>±{centimeters(mad)}{!narrow && ' MAD'}</span>
    </span>
  ]
}

const key = (mark: VNode, label: string): VNode => (
  <span class='inline-flex items-center gap-4 whitespace-nowrap'>
    <svg aria-hidden='true' height={12} width={14}>{mark}</svg>{label}
  </span>
)

/**
 * The symbols beneath the drawing, including the two distinct marks
 * superimposed on the bars.
 */
function legend(narrow: boolean): VNode {
  return (
    <div class='flex flex-wrap justify-between gap-x-12 gap-y-4 px-10 pt-4 pb-7 pier-mono text-9.5 tracking-0.04 text-pier-murmur'>
      <div class='flex flex-wrap gap-x-10 gap-y-4'>
        {key(<path class='pen-deep stroke-2' d='M0 6H14' />, 'NOAA well')}
        {key(<circle class='fill-pier-dot' cx={7} cy={6} r={3.5} />, 'SWOT pass')}
        {key(<path class='pen-celadon-text stroke-1.5' d='M1 5Q7 9 13 5' />, 'Radar ping')}
      </div>
      <div class='flex flex-wrap gap-x-10 gap-y-4'>
        {key(<path class='pen-ink stroke-1.3' d='M1 6H13M1 3V9M13 3V9' />, narrow ? '±MAD (cm)' : '±MAD spread (cm)')}
        {key(<path class='pen-apricot-text stroke-2.25' d='M7 0V12' />, `Median ${OFFSET}`)}
      </div>
    </div>
  )
}

/** The station, overall offset, spread, and local playback control. */
function heading(narrow: boolean, still: boolean, selected: boolean, held: boolean, toggle: () => void): VNode {
  return (
    <div class='flex flex-wrap items-center justify-between gap-x-16 gap-y-8'>
      <div class='flex flex-wrap items-baseline gap-x-12 gap-y-4'>
        <span class='font-title text-18 leading-1.2 text-ink'>{NAME}</span>
        <span class='pier-mono text-pier-murmur'>{SUM}</span>
      </div>
      <div class='flex items-center gap-12'>
        <span class='inline-flex items-baseline gap-6 rounded-8 border border-solid border-apricot-shown/45 bg-apricot-shown/10 px-10 py-4 pier-mono text-ink'>
          <span class={['font-title font-400 tracking-0', narrow ? 'text-18' : 'text-21']}>
            {figure(pier.OVERALL.median, { signed: true })}
          </span>
          CM <span class='text-apricot-text'>± {centimeters(pier.OVERALL.mad)}</span>
        </span>
        <button class='tm-button focus-visible:focus-ring' disabled={still && !selected} onClick={toggle} type='button'>
          {still ? 'Reset' : selected ? 'Resume' : held ? 'Play' : 'Hold'}
        </button>
      </div>
    </div>
  )
}

/**
 * Keep the tide mounted under the static view. Hiding it without changing
 * its animations lets every mark resume at the instant the reader held it.
 */
function basinOf(
  shown  : Layout,
  id     : string,
  tide   : VNode,
  active : number | undefined,
  { pass, slider, taps }: ReturnType<typeof useSelection>
): VNode {
  return (
    <div class='min-w-0 pier-basin rounded-8 border border-solid border-toronto-shown/30'>
      <div class='relative rounded-8 select-none focus-visible:focus-ring' {...slider.thumb} {...taps}>
        <div class={active === undefined ? '' : 'invisible'}>{tide}</div>
        {active !== undefined && (
          <div class='absolute inset-0'>{stageOf(shown, `${id}-still`, active, pass.value)}</div>
        )}
      </div>
      {legend(shown.tier === 'narrow')}
    </div>
  )
}

/** Each button selects the same band in the well and on the plot. */
function railOf(
  tier     : Tier,
  selected : number | undefined,
  active   : number | undefined,
  { choose, leave, preview }: ReturnType<typeof useSelection>
): VNode {
  const narrow = tier === 'narrow'
  return (
    <div class={['grid min-w-0', tier === 'wide' ? 'grid-cols-4 gap-8' : 'grid-cols-2 gap-6']}>
      {pier.BANDS.map((row, i) => (
        <button aria-label={`${pier.bandNamed(row)}, ${row.count} passes, median ${centimeters(row.median, { signed: true })}, median absolute deviation ${centimeters(row.mad)}`}
          aria-pressed={selected === i} class={[
            'grid min-w-0 cursor-pointer gap-5 rounded-8 border border-solid text-left pier-mono text-ink focus-visible:focus-ring',
            narrow ? 'px-8 py-7 text-9.5 tracking-0.04' : 'px-11 py-9',
            BARS[i],
            active === undefined
              ? i === pier.RESTING ? 'border-apricot-shown/70 bg-apricot-shown/12' : 'border-toronto-shown/30 bg-raised/60'
              : i === active ? 'border-apricot-shown/70! bg-apricot-shown/12!' : 'border-toronto-shown/30! bg-raised/60!'
          ]}
          onClick={() => { choose(i) }} onMouseenter={() => { preview.start(i) }} onMouseleave={leave} type='button'>
          {meterOf(row, narrow)}
        </button>
      ))}
    </div>
  )
}

/**
 * The front page's comparison at Maine State Pier. A tap in the plot picks the
 * nearest dot. The slider steps through every pass by gauge height, so
 * even overlapping observations remain available from the keyboard.
 */
export const Pier = defineComponent({
  name: 'PortlandPier',

  setup(_, { slots }) {
    const { across, box } = useColumn()
    const layout          = computed(() => layoutOf(across.value))
    const id              = useId()
    const tide            = computed(() => stageOf(layout.value, id))
    const { paused }      = useMotion()
    const mounted         = useMounted()
    const reduced         = usePreferredReducedMotion()
    const held            = ref(false)
    const selection       = useSelection(layout)
    const { band, clear, hover, pass } = selection

    return (): VNode => {
      const shown    = layout.value
      const narrow   = shown.tier === 'narrow'
      const picked   = pass.value === undefined ? undefined : pier.PLACED[pass.value]
      const selected = picked?.band ?? band.value
      const active   = selected ?? hover.value
      const still    = mounted.value && (paused.value || reduced.value === 'reduce')
      const toggle   = (): void => {
        held.value = selected === undefined && !held.value
        clear()
      }
      return (
        <div class='tr' ref={box}>
          <figure aria-label='SWOT and NOAA water heights at Maine State Pier' class={[
            'mx-0 mt-24 mb-0 grid min-w-0 gap-12 tm-bubble pier-figure',
            narrow ? 'p-13' : 'px-18 py-16', (held.value || still || active !== undefined) && 'pier-held'
          ]}>
            {heading(narrow, still, selected !== undefined, held.value, toggle)}
            {basinOf(shown, id, tide.value, active, selection)}
            <div aria-live='polite' class={['flex flex-wrap items-center justify-center gap-x-12 gap-y-4 pier-mono', narrow ? 'min-h-36' : 'min-h-20']}>
              {picked
                ? pier.readoutOf(picked.trace).map((text, i) => (
                  <span class={['whitespace-nowrap', ['text-ink', 'text-link', 'text-apricot-text', 'text-apricot-text'][i]]}>{text}</span>
                ))
                : 'Select a dot or use the arrow keys to inspect a pass'}
            </div>
            {railOf(shown.tier, selected, active, selection)}
          </figure>
          {slots.default?.()}
        </div>
      )
    }
  }
})
