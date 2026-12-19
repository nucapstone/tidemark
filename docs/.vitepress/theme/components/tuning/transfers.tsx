import * as svg                                    from '@tidemark/kit/drawing'
import { type VNode, defineComponent, ref, useId } from 'vue'

import * as tuning         from '../../../lib/shared/tuning/transfers.ts'
import { LOOK, useColumn } from '../../shared/drawn.tsx'
import { type Frame, PARTS, callouts, cm, frameOf, holding, scaledRuler, scoreTicks, words } from './rulers.tsx'

/**
 * The stroke and opacity each strand role takes at rest, highlighted when its
 * radius root is held, or dimmed while another radius root is held.
 */
const ROLE_STROKE: Readonly<Record<tuning.StrandRole, { dim: string, lit: string, rest: string }>> = {
  best : {
    dim  : 'stroke-celadon-shown stroke-3.25 opacity-10',
    lit  : 'stroke-celadon-shown stroke-3.25 opacity-100',
    rest : 'stroke-celadon-shown stroke-3.25 opacity-100'
  },
  kept : {
    dim  : 'stroke-toronto-shown stroke-3.25 opacity-10',
    lit  : 'stroke-toronto-shown stroke-3.25 opacity-100',
    rest : 'stroke-toronto-shown stroke-3.25 opacity-100'
  },
  out  : {
    dim  : 'stroke-quiet stroke-1.2 opacity-10',
    lit  : 'stroke-quiet stroke-1.2 opacity-90',
    rest : 'stroke-quiet stroke-1.2 opacity-28 dark:opacity-35'
  },
  past : {
    dim  : 'stroke-october-shown stroke-1.3 opacity-10',
    lit  : 'stroke-october-shown stroke-1.3 opacity-100',
    rest : 'stroke-october-shown stroke-1.3 opacity-40'
  },
  tie  : {
    dim  : 'stroke-ink stroke-1.4 opacity-10',
    lit  : 'stroke-ink stroke-1.4 opacity-100',
    rest : 'stroke-ink stroke-1.4 opacity-35 dark:opacity-45'
  }
}

/**
 * The plain-language headline reading the picked trade from the shipped data.
 */
const HEADLINE = `At ${tuning.PICK_KM} km with ${tuning.NAMES[tuning.PICK.transfer].toLowerCase()}, the pick ties the best without widening`

/**
 * The accessible summary for the SVG image.
 */
const SUMMARY = `Every shipped tuning setting as a strand from its reach around the gauge up to its held-out error: best ${cm(tuning.PICK.best)} cm at ${tuning.BEST_ROW.radius_m / 1000} km with no transfer, kept ${cm(tuning.PICK.rms)} cm at ${tuning.PICK_KM} km within the ${cm(tuning.PICK.margin)} cm one-standard-error margin`

/**
 * A setting's smooth cubic strand from its radius root on the lower ruler up
 * to its held-out score on the upper ruler.
 */
function linkOf(f: Frame, strand: tuning.Strand): string {
  const x0   = f.kmX(strand.km)
  const y0   = f.bot - 3.5
  const x1   = f.sx(strand.rms)
  const bend = (y0 - f.top) * 0.5
  return `M${svg.fmt(x0)} ${svg.fmt(y0)} C${svg.fmt(x0)} ${svg.fmt(y0 - bend)} ${svg.fmt(x1)} ${svg.fmt(f.top + bend)} ${svg.fmt(x1)} ${svg.fmt(f.top)}`
}

/**
 * Staggers each strand's load draw-in by its reach, drawing the best and kept
 * strands last on top.
 */
const delayOf = (strand: tuning.Strand): string =>
  strand.role === 'best' || strand.role === 'kept'
    ? 'var(--tm-time-arrive)'
    : `calc(${tuning.RADII_KM.indexOf(strand.km)} * var(--tm-time-lag))`

/**
 * Renders every clipped strand connecting its lower reach root to its upper
 * held-out score, dimming non-matching radii while one root is held.
 */
function strandsOf(f: Frame, clip: string, held: number | null): VNode {
  return (
    <g clip-path={`url(#${clip})`}>
      {tuning.STRANDS.map(strand => {
        const state = held === null ? 'rest' : held === strand.km ? 'lit' : 'dim'
        return (
          <path
            class={[PARTS.strand(), ROLE_STROKE[strand.role][state]]}
            d={linkOf(f, strand)}
            data-radius={strand.km}
            data-role={strand.role}
            data-strand={strand.key}
            data-transfer={strand.transfer}
            pathLength={1}
            stroke-linecap='round'
            style={{ animationDelay: delayOf(strand) }}
          />
        )
      })}
    </g>
  )
}

/**
 * Draws the best and kept rings on the upper score ruler.
 */
function ringsOf(f: Frame): VNode[] {
  const bx = svg.fmt(f.sx(tuning.PICK.best))
  const kx = svg.fmt(f.sx(tuning.PICK.rms))
  return [
    <circle class={[PARTS.bestRing(), PARTS.pop()]} cx={bx} cy={f.top} data-part='best' r={6} style={{ animationDelay: 'var(--tm-time-fill)' }} />,
    <g class={PARTS.pop()} data-part='pick' style={{ animationDelay: 'var(--tm-time-fill)' }}>
      <circle class={PARTS.keptRing()} cx={kx} cy={f.top} r={6} />
      <circle class={PARTS.keptDot()} cx={kx} cy={f.top} r={3} />
    </g>
  ]
}

/**
 * The tuning trade drawn on two horizontal rulers: the reach around the gauge
 * below, scaled linearly across the plain-reduction limit with a break into
 * the transfer-only radii, and the held-out network error above, with every
 * shipped setting linked as a smooth strand from its reach to its score.
 */
export const TransferPanels = defineComponent({
  setup() {
    const column = useColumn(520)
    const drawn  = ref<SVGSVGElement>()
    const held   = ref<number | null>(null)
    const clip   = useId()
    return (): VNode => {
      const f = frameOf(column.across.value)
      const { bot, h, l, r, top, w, wide } = f
      const bx = f.sx(tuning.PICK.best)
      const mx = f.sx(tuning.PICK.margin)
      return (
        <div class={LOOK.base()}>
          <div class={PARTS.plate()}>
            <div class={PARTS.body()}>
              <div class={PARTS.head()}>
                <p class={PARTS.title()} data-part='headline'>{HEADLINE}</p>
              </div>
              <div class={PARTS.stage()} ref={element => { column.box.value = element as HTMLElement | undefined }}>
                <svg aria-label={SUMMARY} class={PARTS.svg()} data-part='panels' onPointerdown={holding(f, drawn, held)} onPointerleave={() => { held.value = null }} onPointermove={holding(f, drawn, held)} ref={drawn} role='img' viewBox={`0 0 ${w} ${h}`}>
                  <defs><clipPath id={clip}><rect height={h} width={svg.fmt(r - l + 8)} x={l - 4} y={0} /></clipPath></defs>
                  <rect class={PARTS.band()} height={24} width={svg.fmt(mx - bx)} x={svg.fmt(bx)} y={top - 14} />
                  <path class={PARTS.margin()} d={`M${svg.fmt(mx)} ${top - 14} V${top + 10}`} />
                  <path class={PARTS.rule()} d={`M${l} ${top} H${svg.fmt(r)}`} />
                  {strandsOf(f, clip, held.value)}
                  {scaledRuler(f, held.value)}
                  {ringsOf(f)}
                  {scoreTicks(f)}
                  {callouts(f)}
                  {words(l, 16, wide ? 'Error at the gauge, cm · lower is better' : 'Error, cm · lower is better')}
                  {words(l, bot + 67, wide ? `Reach around the gauge, km · to scale up to the ${tuning.PLAIN_LIMIT_KM} km plain limit` : `Reach, km · to scale to ${tuning.PLAIN_LIMIT_KM} km`)}
                </svg>
              </div>
            </div>
          </div>
        </div>
      )
    }
  }
})
