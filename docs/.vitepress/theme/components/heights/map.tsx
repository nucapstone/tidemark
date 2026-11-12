import * as svg       from '@tidemark/kit/drawing'
import { type VNode } from 'vue'

import * as pass              from '../../../lib/shared/heights/pass.ts'
import type { Stage }         from '../../../lib/shared/heights/pace.ts'
import { HEIGHTS }            from '../../../lib/shared/heights/schemas.ts'
import { delayed }            from './bins.tsx'
import { type Frame, mapped } from './frame.ts'
import { PARTS, painted }     from './parts.ts'

/**
 * How a sample's cell stands under `stage`: lit where the reduction keeps it,
 * out of reach, cut by a condition, or clipped.
 */
function stateOf(sample: pass.Sample, stage: Stage): string | undefined {
  if (!stage.within.has(sample)) return 'away'
  if (!stage.usable.has(sample)) return 'cut'
  return stage.height !== null && !stage.kept.has(sample) ? 'clip' : undefined
}

/**
 * The pass's disc around the gauge, its sea reaching the whole radius the
 * samples were kept within, every sample's cell lit or faded as `stage`
 * leaves it, each at its moment in `waits`, the reach ring at `reach` meters,
 * the swath's outer edge dashed across the sea, the gauge, the north, and a
 * scale bar, each cell in its surface's hue.
 *
 * Args:
 *   frame  : Where the drawing places each part.
 *   cells  : Each sample's cell as a path on the disc, in the order of the
 *            samples.
 *   stage  : The samples the settings leave and keep.
 *   reach  : The radius the reach ring stands at, in meters.
 *   waits  : The milliseconds each sample that changes waits before it does.
 *   gauged : The gauge's pass the samples come from.
 */
export function disc(
  frame : Frame,
  cells : readonly string[],
  stage : Stage,
  reach : number,
  waits : ReadonlyMap<pass.Sample, number>,
  gauged: pass.Gauged
): VNode[] {
  const { cx, cy, r } = frame
  const [from, to] = gauged.edge().map(point => mapped(frame, point))
  const bar = HEIGHTS.figure.bar / pass.PASS.radius * r
  return [
    <defs><clipPath id='tm-pass-sea'><circle cx={svg.fmt(cx)} cy={svg.fmt(cy)} r={svg.fmt(r + 8)} /></clipPath></defs>,
    <circle class={PARTS.sea()} cx={svg.fmt(cx)} cy={svg.fmt(cy)} data-zoom='ground' r={svg.fmt(r + 8)} />,
    <g data-zoom='samples'>{gauged.samples.map((sample, place) => (
      <path
        class={PARTS.cell()}
        d={cells[place]}
        data-state={stateOf(sample, stage)}
        style={{ ...painted(sample.surface), ...delayed(waits.get(sample)) }}
      />
    ))}</g>,
    <g data-zoom='rings'>
      <path class={PARTS.edge()} clip-path='url(#tm-pass-sea)' d={svg.trail([from!, to!])} />
      <text class={PARTS.label()} text-anchor='middle' x={svg.fmt(cx)} y={svg.fmt(cy - r - 14)}>N</text>
      <path class={PARTS.bar()} d={svg.level(cy + r + 30, cx - r, cx - r + bar)} />
      <text class={PARTS.label()} x={svg.fmt(cx - r + bar + 8)} y={svg.fmt(cy + r + 34)}>
        {`${HEIGHTS.figure.bar / 1000} km`}
      </text>
    </g>,
    <circle class={PARTS.ring()} cx={svg.fmt(cx)} cy={svg.fmt(cy)} data-zoom='reach' r={svg.fmt(reach / pass.PASS.radius * r)} />,
    <circle class={PARTS.gauge()} cx={svg.fmt(cx)} cy={svg.fmt(cy)} data-zoom='mark' r={HEIGHTS.figure.gauge} />
  ]
}

/**
 * Each sample's cell of `gauged`'s pass as a path on the disc `frame` places,
 * in the order of the samples.
 */
export const cellsOn = (frame: Frame, gauged: pass.Gauged): string[] =>
  gauged.samples.map(sample => svg.polygon(gauged.cell(sample).map(corner => mapped(frame, corner))))
