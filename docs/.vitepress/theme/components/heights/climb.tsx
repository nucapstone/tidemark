import { useSettled } from '@tidemark/kit/motion'
import { type Ref, type VNode, computed, defineComponent, ref, useId } from 'vue'

import * as gauges                                                                    from '../../../lib/shared/findings/gauges.ts'
import * as found                                                                     from '../../../lib/shared/findings/traces.ts'
import { type Beat, USUAL, beatsOf, by, cm, geoOf, m, seaOf, tierOf }                 from '../../../lib/shared/heights/climb.ts'
import { figureOf, useFigure }                                                        from '../../shared/cards.tsx'
import { LOOK, MATH }                                                                 from '../../shared/drawn.tsx'
import { PASS, STATION }                                                              from '../../shared/picks.ts'
import { nameOf }                                                                     from './places.ts'
import { type ClimbTabs, SURFACES, at, sceneOf, useClimbTabs }                        from './scene.tsx'

/**
 * A term in the math italic with its subscript.
 */
const letterOf = (letter: string, sub = ''): VNode => (
  <span class='text-ink' style={{ ...MATH, fontSize: 'var(--tm-em-1\\.2)', lineHeight: 1.1 }}>
    {letter}{sub ? <sub style={{ fontSize: 'var(--tm-em-0\\.6)' }}>{sub}</sub> : null}
  </span>
)

/**
 * The table every figure folds shut beneath it, each gauge's median steps.
 */
const table = (): VNode[] => [
  <table>
    <thead>
      <tr>{['Gauge', 'Passes', 'Ellipsoid', 'Frame', 'Geoid Height', 'Land', 'NAVD 88, 2010.0'].map(head => <th>{head}</th>)}</tr>
    </thead>
    <tbody>
      {USUAL.map(one => (
        <tr>
          <td>{one.name}</td><td>{one.passes}</td><td>{m(one.ellipsoid)}</td><td>{m(one.frame)}</td>
          <td>{m(one.geoid)}</td><td>{cm(one.land)}</td><td>{cm(one.navd)}</td>
        </tr>
      ))}
    </tbody>
  </table>
]

/**
 * The row of beat `i`: its length's letter and name, the change it makes, and
 * what the sea then reads and from which zero, the last read large in
 * Apricot. A press steps the drawing to the beat `b` names, and ends the
 * play-through where `opened`.
 */
function rowOf(each: Beat, i: number, b: number, opened: Ref<boolean>, tabs: ClimbTabs, narrow: boolean): VNode {
  return (
    <button
      {...tabs.trigger(String(i))}
      class={[
        'grid min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-12 rounded-6 py-8 pe-10 ps-12 text-start',
        'hover:wash-ink/6 focus-visible:focus-ring motion-safe:transition-colors',
        i === b ? 'wash-ink/6' : i > b ? 'opacity-60' : '',
        opened.value ? '' : SURFACES
      ]}
      style={{ ...(opened.value ? {} : at(i)), borderInlineStart: `var(--tm-stroke-3) solid var(--tm-${each.hue}-shown)` }}
    >
      <span class='grid min-w-0 gap-2'>
        <span class='flex min-w-0 items-baseline gap-8'>{letterOf(each.letter, each.sub)}<span class='min-w-0 text-15/normal text-ink'>{each.name}</span></span>
        {i ? <span class='font-numerals text-12 text-quiet tabular-nums'>{each.change}</span> : null}
      </span>
      <span class='grid justify-items-end gap-2'>
        <span class={['whitespace-nowrap font-title tabular-nums', i === 3 ? `${narrow ? 'text-24/normal' : 'text-32/normal'} text-apricot-text` : 'text-20/normal text-ink']}>{each.reads}</span>
        <span class='max-w-176 text-end text-13/normal text-quiet'>{each.from}</span>
      </span>
    </button>
  )
}

/**
 * The climb of the pass the page's filter picks from the ellipsoid to NAVD 88
 * at 2010.0, read as a ledger: each beat a row holding its step's length and,
 * large, what the sea then reads and from which zero, a mark gliding down to
 * the zero the row names as a row steps the drawing. The four lengths surface
 * in turn on the mount, until a reader presses a row.
 */
export const PassClimb = defineComponent({
  name: 'PassClimb',

  setup() {
    const held    = useFigure()
    const trace   = computed(() => gauges.traceAt(gauges.tracedOf(STATION.value), PASS.value))
    const stands  = computed(() => found.standsOf(trace.value).heights)
    const settled = [0, 1, 2, 3, 4].map(i => useSettled(() => stands.value[i]!))
    const beat    = ref(3)
    const opened  = ref(false)
    const scene   = useId()
    const tabs    = useClimbTabs(beat, opened, scene)
    return () => {
      const across = Math.max(held.width(), 280)
      const tier   = tierOf(across)
      const sea    = seaOf(settled.map(each => each.value))
      const beats  = beatsOf(sea)
      const b      = beat.value
      const inner  = across - 30
      const g      = geoOf(tier, tier === 'wide' ? Math.round(inner * 0.58) : inner, sea)
      const said   = `${nameOf(STATION.value)}, ${found.dayOf(trace.value)}: the sea reads ${beats[b]!.reads} ${beats[b]!.from}`
      const art    = sceneOf(g, b, !opened.value, tier === 'narrow', said, scene)
      const ledger = (
        <div class='grid min-w-0 gap-6'>
          <div class='grid grid-cols-[minmax(0,1fr)_auto] gap-12 ps-14 pe-10 caps text-quiet'><span>Each step</span><span>The sea reads</span></div>
          <div {...tabs.list} class={['grid min-w-0 gap-6', by(tier, '', 'grid-cols-2', '')]}>
            {beats.map((each, i) => rowOf(each, i, b, opened, tabs, tier === 'narrow'))}
          </div>
        </div>
      )
      const body = tier === 'wide'
        ? <div {...tabs.root} class='grid grid-cols-[58fr_42fr] items-center gap-24'>{art}{ledger}</div>
        : <div {...tabs.root} class='grid gap-14'>{art}{ledger}</div>
      return figureOf(held, 'pass-climb', [<div class={[LOOK.chart(), 'p-14']}>{body}</div>], table)
    }
  }
})
