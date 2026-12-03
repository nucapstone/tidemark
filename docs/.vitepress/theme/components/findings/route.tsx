import type { Choice }                     from '@tidemark/kit/controls'
import * as svg                            from '@tidemark/kit/drawing'
import { tv }                              from 'tailwind-variants/lite'
import type { FunctionalComponent, VNode } from 'vue'

import { figure }    from '../../../lib/shared/common/lengths.ts'
import { MONTHS }    from '../../../lib/shared/findings/predicted.ts'
import * as routes   from '../../../lib/shared/findings/route.ts'
import type { Stop } from '../../../lib/shared/findings/shore.ts'
import { HALO }      from './tidal.tsx'

/**
 * The name a route sets beside a stop, if it sets one.
 */
type Named = (stop: Stop, picked: boolean) => VNode | null

interface Props {
  readonly choice  : Choice<string>
  readonly station : string
  readonly tall    : number
  readonly tie?    : svg.Point
  readonly width   : number
}

/**
 * Where a name stands right of the line of a route running down the coast, and
 * how far each of its letters runs, in pixels, as the mono face sets them at 11
 * pixels and the `caps` utility spaces them.
 */
const NAMED = { across: 64, letter: 7.84, past: 10 } as const
/**
 * The parts of a route: its line over a broad wash of itself, each stop as a
 * ring the keyboard's focus reaches around a disc, and the tie from the stop
 * picked to the recorder.
 */
const PARTS = tv({
  slots: {
    base  : 'relative',
    count : 'font-numerals text-11 font-700',
    disc  : 'stroke-1.5',
    drawn : 'pointer-events-none absolute inset-0 block overflow-visible',
    line  : 'pen-toronto-shown stroke-3.5',
    name  : 'caps',
    ring  : 'pen-toronto-shown stroke-2',
    side  : 'font-numerals text-11 uppercase',
    stop  : 'absolute size-30 cursor-pointer rounded-pill data-focus-visible:focus-ring',
    tie   : 'pen-ink stroke-1.25',
    under : 'fill-none stroked-toronto-shown/35 stroke-9'
  },

  variants: {
    picked: {
      false : {
        count : 'fill-ink',
        disc  : 'fill-raised stroke-ink',
        name  : 'fill-quiet',
        side  : 'fill-quiet'
      },
      true  : {
        count : 'fill-raised',
        disc  : 'fill-ink stroke-raised',
        name  : 'fill-ink font-700',
        side  : 'fill-ink font-700'
      }
    }
  }
})
/**
 * Half a stop's target, in pixels.
 */
const REACH = 15

/**
 * A route as its line and its stops, each a press or the arrow keys picks, with
 * whatever `tied` joins to the line.
 */
function drawn(props: Props, route: routes.Route, named: Named, tied: VNode | null = null): VNode {
  const { choice, station, tall, width } = props

  const parts = PARTS()
  const line  = svg.eased(route.line, 6)
  return (
    <div
      {...choice.group}
      aria-label='NOAA station'
      class={parts.base()}
      style={{ height: `${tall}px`, width: `${width}px` }}
    >
      <svg
        aria-hidden='true'
        class={parts.drawn()}
        height={tall}
        viewBox={`0 0 ${width} ${tall}`}
        width={width}
      >
        <path class={parts.under()} d={line} stroke-linecap='round' stroke-linejoin='round' />
        <path class={parts.line()} d={line} stroke-linecap='round' stroke-linejoin='round' />
        {tied}
      </svg>
      {route.stops.map(stop => stopped(choice, stop.name === station, stop, named))}
    </div>
  )
}

const missOf = (station: string): string => figure(MONTHS[station]!.most, { places: 0 })

/**
 * A stop as a disc holding its station's largest miss, with the name `named`
 * sets beside it.
 */
function stopped(choice: Choice<string>, picked: boolean, stop: Stop, named: Named): VNode {
  const parts       = PARTS({ picked })
  const [x, y]      = stop.at
  const centers     = { cx: svg.fmt(x), cy: svg.fmt(y) }
  const [left, top] = [svg.fmt(x - REACH), svg.fmt(y - REACH)]
  return (
    <label {...choice.option(stop.name)} class={parts.stop()} style={{ left: `${left}px`, top: `${top}px` }}>
      {choice.radio(stop.name, { 'aria-label': `${stop.name}, largest miss ${missOf(stop.name)} mm` })}
      <svg
        aria-hidden='true'
        class='absolute inset-0 block overflow-visible'
        viewBox={`${left} ${top} ${2 * REACH} ${2 * REACH}`}
      >
        {picked ? <circle {...centers} class={parts.ring()} r={REACH} /> : null}
        <circle {...centers} class={parts.disc()} r={11} />
        <text
          class={parts.count()}
          dominant-baseline='central'
          text-anchor='middle'
          x={centers.cx}
          y={svg.fmt(y + 0.5)}
        >
          {missOf(stop.name)}
        </text>
        {named(stop, picked)}
      </svg>
    </label>
  )
}

/**
 * The stations along a route across a narrow column, each named where its name
 * meets no other.
 */
export const RouteAcross: FunctionalComponent<Omit<Props, 'tall' | 'tie'>> = props => {
  const { tall } = routes.ACROSS
  const route    = routes.acrossRoute(props.width)
  const names    = routes.labeled(props.station, route.stops, props.width)
  return drawn({ ...props, tall }, route, ({ name }, picked) => {
    const at = names.get(name)
    return at
      ? (
        <text
          {...HALO}
          class={[PARTS().side({ picked }), 'stroke-raised']}
          stroke-width={6}
          x={svg.fmt(at[0])}
          y={svg.fmt(at[1])}
        >
          {routes.townOf(name)}
        </text>
      )
      : null
  })
}

/**
 * The stations along a route down a wide column, each named beside the line,
 * with a tie from the name of the one picked to `tie`, where the recorder draws
 * the line at its largest miss.
 */
export const RouteDown: FunctionalComponent<Props> = props => {
  const { station, tall, tie, width } = props

  const route  = routes.downRoute(tall)
  const parts  = PARTS()
  const picked = route.stops.find(stop => stop.name === station)!
  const from   = NAMED.across + routes.townOf(station).length * NAMED.letter + NAMED.past
  return drawn(
    props,
    route,
    ({ at, name }, on) => (
      <text
        class={parts.name({ picked: on })}
        dominant-baseline='central'
        x={NAMED.across}
        y={svg.fmt(at[1])}
      >
        {routes.townOf(name)}
      </text>
    ),
    tie
      ? (
        <g data-part='tie'>
          <path
            class={parts.tie()}
            d={`M${svg.xy([from, picked.at[1]])} H${width - 8} V${svg.fmt(tie[1])} H${svg.fmt(tie[0])}`}
            stroke-dasharray='1 3'
            stroke-linecap='round'
          />
          <circle class='fill-ink' cx={svg.fmt(tie[0])} cy={svg.fmt(tie[1])} r={2} />
        </g>
      )
      : null
  )
}
