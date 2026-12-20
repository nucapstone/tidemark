import * as svg       from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { figure }                  from '../../../../lib/shared/common/lengths.ts'
import { type Layout, by }         from '../../../../lib/shared/front/pier/layout.ts'
import { BANDS, PLACED, RESTING }  from '../../../../lib/shared/front/pier/passes.ts'
import { tideOf }                  from '../../../../lib/shared/front/pier/tide.ts'
import { craftOf }                 from './instruments.tsx'
import { type Station, stationOf } from './station.tsx'

const WASH = [
  'motion-safe:animate-pier-band-0', 'motion-safe:animate-pier-band-1',
  'motion-safe:animate-pier-band-2', 'motion-safe:animate-pier-band-3'
]

const distance = (amount: number): string => `calc(${svg.fmt(amount)} * var(--tm-space-1))`

/**
 * The drafting grid, the depth washes, and the meter rules behind both
 * the wharf and the observations. The dashed rule marks NAVD 88.
 */
function gridOf({ foot, left, right, start, top, y }: Layout): VNode {
  const grid = [
    ...svg.range(left, right, 20).map(at => svg.plumb(at, top, foot)),
    ...svg.range(top, foot, 20).map(at => svg.level(at, left, right))
  ]
  return (
    <g>
      <path class='pen-deep stroke-0.75 opacity-10' d={grid.join(' ')} />
      {[-220, -150, -50, 50].map((bottom, i) => (
        <rect class='fill-toronto-shown' height={svg.fmt(y(bottom) - y(i * 100 - 150))} opacity={(4 - i) * 0.045}
          width={right - start} x={start} y={y(i * 100 - 150)} />
      ))}
      {[-200, -100, 0, 100, 200].map(cm => (
        <g>
          <path class={cm === 0 ? 'pen-ink stroke-1.25 opacity-62' : 'pen-rule stroke-1 opacity-50'}
            d={svg.level(y(cm), left - 2, right)} stroke-dasharray={cm === 0 ? '14 5 2 5' : undefined} />
          <text class={cm === 0 ? 'font-700' : ''} text-anchor='end' x={left - 6} y={y(cm) + 4}>
            {`${figure(cm / 100, { signed: true, trimmed: true })} M`}
          </text>
        </g>
      ))}
    </g>
  )
}

/**
 * Keep the shortest axis to three ticks. Longer labels need enough room
 * for the two words at each end to clear the flood and ebb labels.
 */
function ticksOf({ across, foot, x }: Layout): VNode[] {
  const water = across < 680 ? '' : ' WATER'
  const ticks = across < 420 ? [0, 2, 4] : [0, 1, 2, 3, 4]
  return ticks.map(i => {
    const at = x(0.04 + 0.23 * i)
    return (
      <g>
        <path class='pen-rule stroke-1' d={svg.plumb(at, foot, foot + 5)} />
        <text text-anchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'} x={at} y={foot + 17}>
          {[`LOW${water}`, 'FLOOD', `HIGH${water}`, 'EBB', `LOW${water}`][i]}
        </text>
      </g>
    )
  })
}

/**
 * The water in the cutaway and its satellite mark move on separate tracks.
 * The beam ends at the mark, with its upper end clipped by the casing.
 */
function waterOf(station: Station, height: number, id: string, still: boolean): VNode {
  const { mouth, wellLeft: left, wellMid: mid, wellRight: right } = station
  const crest = (amplitude: number, phase: number): string =>
    svg.trail(svg.sampled(left - 40, right + 40, 2, x => amplitude * Math.sin(x / 32 * svg.TAU + phase)))
  const front = crest(2.1, 0)
  return (
    <g>
      {!still && [0, 1, 2].map(i => (
        <g transform={`translate(${mid} ${mouth + 4})`}>
          <path class='pen-celadon-shown stroke-1.5 opacity-0 motion-safe:animate-pier-ping'
            d='M-7 0Q0 4 7 0' style={{ animationDelay: `calc(-${i} * var(--tm-pier-beat) / 3)` }} />
        </g>
      ))}
      <g class={still ? '' : 'motion-safe:animate-pier-flood'} style={{ translate: '0 var(--tm-pier-water)' }}>
        <path class={['pen-toronto-shown stroke-1.25 opacity-55', !still && 'motion-safe:animate-pier-roll-back']} d={crest(1.5, 1.8)} />
        <g class={still ? '' : 'motion-safe:animate-pier-roll'}>
          <path d={`${front} V${height} H${left - 40} Z`} fill={`url(#${id}-water)`} />
          <path class='pen-toronto-pale stroke-2' d={front} />
        </g>
        {!still && [0, 1].map(i => (
          <ellipse class='origin-center pen-celadon-shown stroke-1 transform-fill opacity-0 motion-safe:animate-pier-ring'
            cx={mid} cy={1} rx={11} ry={2.8} style={{ animationDelay: `calc(-${i} * var(--tm-pier-beat) / 2)` }} />
        ))}
      </g>
      <g class={still ? '' : 'motion-safe:animate-pier-swot'} style={{ translate: '0 var(--tm-pier-mark)' }}>
        <path class='pen-apricot-shown stroke-2 opacity-75' d={svg.plumb(mid, -height, 0)} />
        <path class='pen-apricot-shown stroke-2' d={svg.level(0, left + 4, right - 4)} />
        <circle class='fill-pier-dot stroke-raised stroke-1.5' cx={mid} cy={0} r={4} />
      </g>
    </g>
  )
}

/**
 * Send all flashes and ripples behind the readings, even when neighboring
 * passes nearly coincide. Draw the selected ring last.
 */
function readings(layout: Layout, id: string, active: number | undefined, pass: number | undefined, still: boolean): VNode {
  const { dots, tier, y } = layout
  const r = by(tier, 3, 3.5, 4)
  return (
    <g>
      {!still && (
        <g clip-path={`url(#${id}-plot)`}>
          {PLACED.map(({ ebb, rise, trace }, i) => {
            const [cx, cy] = dots[i]!
            return (
              <g style={{ '--tm-pier-ebb': ebb, '--tm-pier-rise': rise }}>
                <circle class='origin-center transform-fill opacity-0 motion-safe:animate-pier-flash' cx={cx} cy={cy} fill={`url(#${id}-light)`} r={svg.fmt(r * 3.8)} />
                <ellipse class='origin-center transform-fill pier-wake motion-safe:animate-pier-spread' cx={cx} cy={y(trace.level)} rx={svg.fmt(r * 3.5)} ry={svg.fmt(r * 1.35)} />
                <ellipse class='origin-center transform-fill pier-wake pier-wake-back motion-safe:animate-pier-return' cx={cx} cy={y(trace.level)} rx={svg.fmt(r * 3)} ry={svg.fmt(r * 1.2)} />
              </g>
            )
          })}
        </g>
      )}
      {PLACED.map(({ band, ebb, rise, trace }, i) => {
        const [cx, cy] = dots[i]!
        const level    = y(trace.level)
        return (
          <g class={[!still && 'motion-safe:pier-reading', still && active !== band && pass === undefined && 'opacity-80']}
            style={{ '--tm-pier-ebb': ebb, '--tm-pier-rise': rise }}>
            <path class='pen-apricot-shown stroke-1.25 opacity-70' d={svg.plumb(cx, cy, level)} />
            <path class='pen-deep stroke-1.75' d={svg.level(level, cx - 3, cx + 3)} />
            <circle class={['origin-center fill-pier-dot stroke-raised stroke-1 transform-fill', !still && 'motion-safe:animate-pier-land']}
              cx={cx} cy={cy} r={r} />
          </g>
        )
      })}
      {pass !== undefined && (
        <g transform={`translate(${svg.xy(dots[pass]!)})`}>
          <circle class='pen-ink stroke-2' r={r + 4} />
          <circle class='fill-pier-dot stroke-raised stroke-2' r={r + 1} />
        </g>
      )}
    </g>
  )
}

/** The gradient and clip identifiers belong to one mounted figure. */
const definitions = ({ height, right, start, top }: Layout, id: string): VNode => (
  <defs>
    <radialGradient id={`${id}-light`}>
      <stop offset='0' stop-color='var(--tm-raised)' />
      <stop offset='0.36' stop-color='var(--tm-apricot-shown)' stop-opacity='0.92' />
      <stop offset='1' stop-color='var(--tm-apricot-text)' stop-opacity='0' />
    </radialGradient>
    <clipPath id={`${id}-plot`}><rect height={height} width={right - start} x={start} y={top} /></clipPath>
    <linearGradient id={`${id}-water`} x1='0' x2='0' y1='0' y2='1'>
      <stop offset='0' stop-color='var(--tm-toronto-shown)' stop-opacity='0.54' />
      <stop offset='1' stop-color='var(--tm-toronto-deep)' stop-opacity='0.82' />
    </linearGradient>
  </defs>
)

/**
 * One shared scale and one set of positions for the tide, the well, and
 * the selected pass. A selected band uses its median gauge level.
 */
export function stageOf(layout: Layout, id: string, active?: number, pass?: number): VNode {
  const { across, foot, height, right, start, tier, x, y } = layout
  const still   = active !== undefined
  const station = stationOf(layout, `${id}-well`, still)
  const { mouth, wellMid, wellRight } = station
  const tide    = tideOf(x, y)
  const band    = BANDS[active ?? RESTING]!
  const trace   = pass === undefined ? undefined : PLACED[pass]!.trace
  const level   = y(trace?.level ?? band.level)
  const mark    = y(trace?.height ?? band.level + band.median)
  const moves: Record<string, string> = {
    '--tm-pier-drop'  : distance(Math.min(115, level - mouth - 6)),
    '--tm-pier-mark'  : distance(mark),
    '--tm-pier-water' : distance(level)
  }
  BANDS.forEach((row, i) => {
    moves[`--tm-pier-at${i}`]   = distance(y(row.level))
    moves[`--tm-pier-swot${i}`] = distance(y(row.level + row.median))
  })
  return (
    <svg aria-hidden='true' class='block h-auto w-full fill-ink font-numerals text-10.5 font-500 tracking-0.06'
      height={foot + 28} style={moves} viewBox={`0 0 ${across} ${foot + 28}`} width={across}>
      {definitions(layout, id)}
      {gridOf(layout)}
      <text text-anchor='middle' x={wellMid} y={16}>STILLING WELL</text>
      <text text-anchor='end' x={right} y={16}>{across < 420 ? 'NAVD 88' : 'NAVD 88 · FLOOD & EBB SWEEP'}</text>
      {craftOf([wellMid, 34], by(tier, 0.23, 0.27, 0.29))}
      {tier !== 'narrow' && <text class='edged text-9.5' text-anchor='end' x={right - 4} y={svg.fmt(y(0) - 5.5)}>0 M NAVD 88</text>}
      {station.draw(waterOf(station, height, id, still))}
      {BANDS.map(({ high, low }, i) => (
        <rect class={['fill-apricot-shown', i === (active ?? RESTING) ? 'opacity-12' : 'opacity-0', !still && WASH[i]]}
          height={svg.fmt(y(low) - y(high))} width={right - start} x={start} y={y(high)} />
      ))}
      <path class='fill-toronto-shown opacity-13' d={tide.envelope} />
      <path class='pen-toronto-shown stroke-2 opacity-80' d={tide.curve} />
      <g class={still ? '' : 'motion-safe:animate-pier-flood'} style={{ translate: '0 var(--tm-pier-water)' }}>
        <path class='pen-apricot-shown stroke-2' d={svg.level(0, wellRight + 2, start - 1)} />
        <path class='pen-apricot-shown stroke-1.5 dash-datum' d={svg.level(0, start, right)} />
      </g>
      {readings(layout, id, active, pass, still)}
      {ticksOf(layout)}
      <rect class='cursor-crosshair fill-transparent' height={height} width={right - start} x={start} y={layout.top} />
    </svg>
  )
}
