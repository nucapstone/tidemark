import * as svg       from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

/**
 * The radar on its davit over the well: the stem down from the davit, the
 * clamp, the apricot housing with its status light, and the flared horn
 * opening at `mouth`.
 */
export function radarOf(middle: number, mouth: number, davit: number, scale: number, still: boolean): VNode {
  return (
    <g pointer-events='none'>
      <path class='fill-none stroke-deep stroke-1.8' d={svg.plumb(middle, davit, davit + Math.max(4, mouth - 22 * scale - davit))}
        stroke-linecap='round' />
      <g transform={`translate(${svg.xy([middle, mouth])}) scale(${scale})`}>
        <rect class='fill-deep' height={8} rx={2} width={12} x={-6} y={-32} />
        <rect class='fill-apricot-shown stroke-deep stroke-1.4' height={16} rx={4.5} width={28} x={-14} y={-26} />
        <circle class={['fill-celadon stroke-page stroke-0.9', still ? '' : 'motion-safe:animate-pier-blink']} cx={7.5} cy={-18} r={2.3} />
        <path class='fill-apricot-shown stroke-deep stroke-1.4' d='M-6 -10H6L11 -1Q0 2.2 -11 -1Z' stroke-linejoin='round' />
      </g>
    </g>
  )
}

/**
 * The seabed beneath the pier and the well, a shelf hatched down from its
 * line.
 */
export function seabedOf(from: number, to: number, bed: number, depth = 10): VNode {
  const hatch = svg.range(from + 6, to + 6, 9).map(x => `M${svg.xy([x, bed])} l-7 ${depth}`).join(' ')
  return (
    <g aria-hidden='true' pointer-events='none'>
      <rect class='fill-pier-seabed' height={depth} width={svg.fmt(Math.max(0, to - from))} x={svg.fmt(from)} y={svg.fmt(bed)} />
      <path class='fill-none stroke-deep/65 stroke-1.5' d={svg.level(bed, from, to)} />
      <path class='fill-none stroke-deep/36 stroke-0.9' d={hatch} />
    </g>
  )
}

/**
 * SWOT as its mark draws it, the long boom of its interferometer with a
 * radar paddle canted at each end, the bus between them, and the horn
 * beneath, at `scale` about `at`.
 */
export const craftOf = (at: svg.Point, scale: number): VNode => (
  <g pointer-events='none' transform={`translate(${svg.xy(at)}) scale(${scale})`}>
    <path class='fill-none stroke-apricot-shown stroke-4.5' d='M-56 0H56' stroke-linecap='round' />
    <rect class='fill-toronto-shown stroke-raised stroke-2' height={22} rx={2} transform='translate(-56 0) rotate(-12)' width={5.5} x={-2.75} y={-11} />
    <rect class='fill-toronto-shown stroke-raised stroke-2' height={22} rx={2} transform='translate(56 0) rotate(12)' width={5.5} x={-2.75} y={-11} />
    <rect class='fill-apricot-shown stroke-raised stroke-2.2' height={18} rx={3} width={18} x={-9} y={-9} />
    <path class='fill-celadon-shown stroke-raised stroke-1.8' d='M-4 9L4 9L7.5 16L-7.5 16Z' />
  </g>
)
