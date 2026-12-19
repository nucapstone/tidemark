import { Reach }  from '@tidemark/kit/chrome'
import { Slider } from '@tidemark/kit/controls'
import { fmt, formatted, percent } from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref, shallowRef, useId } from 'vue'

import { useColumn } from '../../../shared/drawn.tsx'
import { mapDrawingOf, mapOf } from './map.tsx'
import { SEARCH } from '../../../../lib/shared/schedule/window.ts'
import { PARTS, READS, phasesOf } from './parts.ts'

/** The margin the grip's track keeps at each side, in pixels. */
const MARGIN = 22

/**
 * One read's mark as the key draws it, at the size of a line of text.
 */
const sample = (mark: (typeof READS)[number]['mark']): VNode => {
  if (mark === 'probe') return <g stroke-linecap='round'><path class={PARTS.probeKey()} d='M3 8h0M11 8h0' /><path class={PARTS.litKey()} d='M19 8h0M27 8h0' /></g>
  if (mark === 'run') return <g><rect class={PARTS.fill()} height={10} width={28} x={1} y={3} /><rect class={PARTS.within()} height={10} width={14} x={15} y={3} /></g>
  return <rect class={PARTS.window()} height={10} width={26} x={2} y={3} />
}

/**
 * The share of the pass the search reads once it has found its window, beside
 * the whole pass.
 */
const bytes = (found: boolean): VNode => (
  <div class={PARTS.bytes()}>
    <div class={PARTS.reading()}>
      <span>{found ? `About ${SEARCH.read.found} MB read` : 'Still reading'}</span>
      <span class={PARTS.quiet()}>{`of about ${SEARCH.read.whole} MB, the whole pass`}</span>
    </div>
    <div class={PARTS.bar()}>
      <span class={[PARTS.barFill(), found ? 'opacity-100' : 'opacity-0']} style={{ width: percent(SEARCH.read.found / SEARCH.read.whole) }} />
    </div>
  </div>
)

/**
 * The grip's track `width` across, each read's stretch in its hue while under
 * way, gray once passed, and the grip at `swept`.
 */
const trackOf = (slider: Slider, width: number, swept: number, now: number): VNode => {
  const run = width - 2 * MARGIN
  return (
    <svg {...slider.track} aria-label='The whole search on one grip' class={[PARTS.plate(), PARTS.sweep()]} height={46} width={width}>
      {READS.map((read, at) => (
        <rect
          {...formatted({ height: 4, width: run * (read.to - read.from) - 3, x: MARGIN + run * read.from + (at ? 1.5 : 0), y: 21 })}
          class={at < now ? 'fill-quiet' : at === now ? read.track : 'fill-rule'}
        />
      ))}
      <g {...slider.thumb} class={PARTS.sweep()}>
        <circle class={PARTS.grip()} cx={fmt(MARGIN + run * swept)} cy={23} r={10} />
      </g>
    </svg>
  )
}

/**
 * The key beneath the map, each read's mark beside its word, the read lit
 * being the one a reader points at in `pointed`, or else the one under way,
 * with its rule set beneath.
 */
const keyOf = (pointed: Reach<number | null>, now: number): VNode => {
  const lit = pointed.shown.value ?? now
  return (
    <div class='grid gap-10 border-t border-rule px-16 py-16'>
      <div class='flex flex-wrap gap-x-24 gap-y-8'>
        {READS.map((read, at) => (
          <span
            class='inline-flex cursor-default items-center gap-8 outline-none'
            data-read={at}
            onBlur={pointed.release}
            onFocus={() => { pointed.hold(at) }}
            onPointerenter={() => { pointed.hold(at) }}
            onPointerleave={pointed.release}
            tabindex={0}
          >
            <svg aria-hidden='true' class={['block duration-settle motion-safe:transition-opacity', at === lit ? 'opacity-100' : 'opacity-40']} height={16} width={30}>{sample(read.mark)}</svg>
            <span class={['caps duration-settle motion-safe:transition-colors', at === lit ? 'text-ink' : 'text-quiet']}>{read.word}</span>
          </span>
        ))}
      </div>
      <div class='grid'>
        {READS.map((read, at) => (
          <p class={['col-start-1 row-start-1 m-0 text-15/1.5 text-ink duration-settle motion-safe:transition-opacity', at === lit ? 'opacity-100' : 'opacity-0']}>{read.rule}</p>
        ))}
      </div>
    </div>
  )
}

/**
 * The window search on pass 285 at its real place on the coast, where one grip
 * sweeps the search up the pass through its three reads, the probes, the run,
 * and the window, and a key beneath draws each read's mark beside its word,
 * the read under way or the one a reader points at lit with its rule.
 */
export const WindowSearch = defineComponent({
  name: 'WindowSearch',

  setup() {
    const { across, box, narrow } = useColumn()
    const reach     = `${useId()}-reach`
    const swept     = ref(0.62)
    const pointed   = new Reach<number | null>(shallowRef(null))
    const mapped    = computed(() => mapOf(across.value, Math.round(across.value * (narrow.value ? 0.95 : 0.72))))
    const slider    = new Slider(swept, {
      fromPointer : event => {
        const left = box.value?.getBoundingClientRect().left ?? 0
        return (event.clientX - left - MARGIN) / (across.value - 2 * MARGIN)
      },
      label     : 'How far the search has come',
      max       : 1,
      min       : 0,
      pans      : true,
      step      : 0.02,
      valueText : value => `${Math.round(value * 100)} percent through the search`
    })

    return (): VNode => {
      const phases = phasesOf(swept.value)
      return (
        <figure {...slider.root} class={PARTS.frame()} ref={box}>
          {mapDrawingOf(mapped.value, phases, reach)}
          {trackOf(slider, across.value, swept.value, phases.now)}
          {keyOf(pointed, phases.now)}
          {bytes(phases.third >= 1)}
          <p class={PARTS.note()}>{`Pass ${SEARCH.moved.pass} on the real coast and gauges, every length to one scale.`}</p>
        </figure>
      )
    }
  }
})
