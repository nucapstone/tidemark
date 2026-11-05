import { flag, fmt, xy } from '@tidemark/kit/drawing'
import { tv }            from 'tailwind-variants/lite'
import type { VNode }    from 'vue'

import { LANED }        from '../../../../lib/shared/gauges/lanes/icons.ts'
import type { Link }    from '../../../../lib/shared/gauges/lanes/link.ts'
import { PLAN }         from '../../../../lib/shared/gauges/lanes/plan.ts'
import * as steps       from '../../../../lib/shared/gauges/lanes/steps.ts'
import type { Reading } from './reading.ts'

const TONES = ['yes', 'no'] as const

/**
 * The parts the plate draws beneath its steps: the faint bands the two outer
 * lanes stand on, each lane's head, whose name darkens under the pointer, and
 * every link in the color of the answer that sends the fetch down it, faint at
 * rest, dashed where the route leaves it out, set back while a held mark does
 * not touch it, and drawn at full strength while one does.
 */
const PARTS = tv({
  slots: {
    band  : '',
    head  : 'group/head',
    icon  : 'fill-none',
    link  : 'fill-none motion-safe:transition-all',
    name  : 'fill-quiet text-11 font-500 tracking-0.1 uppercase group-hover/head:fill-ink',
    reach : 'fill-transparent'
  },

  variants: {
    dim  : { true: { link: 'opacity-20' } },
    held : { false: { link: 'stroke-1.7' }, true: { link: 'stroke-2.6' } },
    off  : { true: { link: 'dash-branch' } },

    lane: {
      disk   : { band: 'veil-link/4', icon: 'stroke-quiet stroke-1.1' },
      erddap : { band: 'veil-seacaller-shown/6', icon: 'stroke-seacaller-shown stroke-1.1' },
      fetch  : { icon: 'stroke-quiet stroke-1.1' }
    }
  }
})

/**
 * The stroke each link takes from the answer that sent the fetch down it, the
 * plain line faint at rest and a held link at full strength.
 */
const LINKED: Readonly<Record<'held' | 'rest', Record<Link['tone'], string>>> = {
  held : { no: 'stroke-apricot-shown', plain: 'raised-stroke-ink/72', yes: 'stroke-link' },
  rest : { no: 'raised-stroke-apricot-shown/42', plain: 'raised-stroke-ink/24', yes: 'raised-stroke-link/38' }
}

/**
 * The bands the two outer lanes sit on, the one on disk and the one at the
 * ERDDAP.
 */
export function bands(): VNode[] {
  const { across, band, box } = PLAN.lanes
  return (['disk', 'erddap'] as const).map(where => (
    <rect
      class={PARTS({ lane: where }).band()}
      data-band={where}
      height={PLAN.height - band.inset * 2}
      rx={box.round}
      width={band.half * 2}
      x={fmt(across[where] - band.half)}
      y={band.inset}
    />
  ))
}

/**
 * The gradients each box's border takes from the color of the answer that led
 * into it.
 */
export const edges = (): VNode[] => TONES.map(tone => (
  <linearGradient id={`tm-lanes-edge-${tone}`} x1={0} x2={1} y1={0} y2={1}>
    <stop class={tone === 'yes' ? 'stop-link' : 'stop-apricot-shown'} offset={0} />
    <stop class={tone === 'yes' ? 'raised-stop-link/50' : 'raised-stop-apricot-shown/48'} offset={1} />
  </linearGradient>
))

/**
 * Each lane's head, its icon and its name centered together over the lane.
 */
export function heads(): VNode[] {
  const { across, band, heads: head } = PLAN.lanes
  const reach                         = {
    height : head.reach,
    width  : 2 * (band.half - band.inset),
    x      : band.inset - band.half,
    y      : -head.lift - head.reach / 2
  }
  return steps.WHERE.map(where => {
    const left  = -(head.gap + steps.NAMED[where].length * head.advance) / 2
    const parts = PARTS({ lane: where })
    return (
      <g class={parts.head()} data-lane={where} transform={`translate(${across[where]} ${head.y})`}>
        <rect class={parts.reach()} {...reach} />
        <path
          class={parts.icon()}
          d={LANED[where]}
          stroke-linecap='round'
          stroke-linejoin='round'
          transform={`translate(${xy([left + head.icon, -head.lift])}) scale(${head.scale})`}
        />
        <text class={parts.name()} data-name='' x={fmt(left + head.gap)}>{steps.NAMED[where]}</text>
      </g>
    )
  })
}

/**
 * One link between two steps, in the color of the answer that sends the fetch
 * down it, dashed where the route leaves it out, set back while a held mark
 * does not touch it, and drawn at full strength while one does.
 */
export function linked(link: Link, reading: Reading): VNode {
  const lit     = reading.lit.value
  const off     = !reading.route.value.links.includes(link.key)
  const touched = lit?.links.has(link.key) ?? false
  const held    = touched && !off
  return (
    <path
      class={[PARTS({ dim: Boolean(lit) && !touched, held, off }).link(), LINKED[held ? 'held' : 'rest'][link.tone]]}
      d={link.d}
      data-in={flag(touched)}
      data-link={link.key}
      data-off={flag(off)}
      data-tone={link.tone}
      key={link.key}
      stroke-linecap='round'
      stroke-linejoin='round'
    />
  )
}
