import { Collapsible }                         from '@tidemark/kit/controls'
import { type PropType, type VNode, computed, defineComponent } from 'vue'

import * as ridges                    from '../../../lib/shared/findings/ridges.ts'
import { LOOK }                       from '../../shared/drawn.tsx'
import { legend }                     from './bars.tsx'
import { Locator }                    from './locator.tsx'
import { HINT, PARTS, WASH, plainOf, type Frame } from './ridgeset.ts'
import { INK }                        from './ridging.ts'

type Ridge = ridges.Ridge

const shown  = (value: number | null): string => value === null ? '—' : ridges.plain(value)
const signed = (value: number | null): string => value === null ? '—' : ridges.bare(value)

/**
 * A figure of the pointed gauge in words, its name quiet and its value in ink.
 */
const figure = (words: string, value: string): VNode => (
  <span class='caps whitespace-nowrap text-quiet'>{words} <span class='text-ink tabular-nums'>{value}</span></span>
)

/**
 * The pointed gauge's figures, on a grid of two columns on a phone so pointing
 * never moves its rows, else as one wrapped line.
 */
const factsOf = (gauge: Ridge, phone: boolean): VNode => {
  const words = [
    figure('Bias', signed(gauge.bias)),
    figure('SD', `±${shown(gauge.deviation)}`),
    figure('RMSD', shown(gauge.rmsd)),
    figure('Median', signed(gauge.median)),
    figure('Passes', String(gauge.passes)),
    figure('Screened', String(gauge.screened))
  ]
  return phone
    ? <div class='grid grid-cols-[repeat(2,max-content)] items-start gap-x-14 gap-y-4'>{words}</div>
    : <div class='flex flex-wrap gap-x-16 gap-y-4'>{words}</div>
}

/**
 * One of the bar's two faces, stacked on the other so the bar keeps one
 * height, fading in after the other fades out.
 */
const layer = (frame: Frame, seen: boolean, inner: VNode): VNode => (
  <div aria-hidden={seen ? undefined : 'true'} class='min-w-0' style={{
    gridArea: '1 / 1', opacity: seen ? 'var(--tm-opacity-100)' : 0, visibility: seen ? 'visible' : 'hidden',
    transition: frame.still ? 'none' : seen ? 'opacity var(--tm-time-fade) var(--tm-glide) var(--tm-time-lag), visibility 0ms var(--tm-ease-steady) var(--tm-time-lag)' : 'opacity var(--tm-time-hover) var(--tm-glide), visibility 0ms var(--tm-ease-steady) var(--tm-time-hover)'
  }}>{inner}</div>
)

/**
 * The bar's words: the sentence it opens on, and over it the name and figures
 * of `sized`, the gauge last named, held hidden so the bar keeps one height.
 */
const cellOf = (frame: Frame, sized: Ridge): VNode => (
  <div class='grid min-w-0'>
    {layer(frame, !frame.on, <p class={PARTS.hint()}>{HINT}</p>)}
    {layer(frame, Boolean(frame.on), (
      <div class='grid content-start gap-6'>
        <p class={[PARTS.title(), frame.is ? 'truncate' : '']} style={{ color: INK }}>{sized.short}</p>
        {factsOf(sized, frame.is)}
      </div>
    ))}
  </div>
)

/**
 * The press that opens and closes the key.
 */
const pressOf = (key: Collapsible): VNode => (
  <button {...key.trigger} class={[LOOK.press(), 'shrink-0 self-start whitespace-nowrap']}>
    {key.open ? 'Hide key' : 'Key'}
  </button>
)

/**
 * The one bar that stays at the top: the small map, the figures of the gauge
 * reached, the press for the key, and the key where it is open.
 */
const RidgeBar = defineComponent({
  name  : 'RidgeBar',
  props : { frame: { required: true, type: Object as PropType<Frame> } },

  setup(props) {
    const key = new Collapsible(computed({
      get : () => props.frame.opened,
      set : next => { if (next !== props.frame.opened) props.frame.toggleKey() }
    }))
    return (): VNode => {
      const { frame }              = props
      const { is, laid, on, told } = frame
      const hue   = on ? INK : 'var(--tm-link)'
      const cell  = cellOf(frame, told ?? ridges.RIDGES[0]!)
      const press = pressOf(key)
      return (
        <div {...key.root} class={[PARTS.bar(), is ? 'p-8' : 'px-10 py-8']} data-header='' style={{
          background: on ? WASH.reached : WASH.bar, borderColor: hue,
          top: `${frame.top + 8}px`, transition: frame.still ? 'none' : 'background-color var(--tm-time-fade) var(--tm-glide), border-color var(--tm-time-fade) var(--tm-glide)'
        }}>
          <div aria-hidden='true' class='pointer-events-none absolute bg-raised' style={{ bottom: '100%', height: '9px', left: '-17px', right: '-14px' }} />
          <div class={['flex items-start', is ? 'gap-10' : 'gap-14']}>
            <Locator among={ridges.RIDGES} dot={gauge => plainOf(gauge).line} height={laid.map[1]} hue={told ? INK : hue} shown={on} still={frame.still} width={laid.map[0]} />
            {is
              ? <div class='grid min-w-0 flex-1 content-start gap-8'>{cell}{press}</div>
              : [<div class='grid min-w-0 flex-1'>{cell}</div>, press]}
          </div>
          {key.open ? <div {...key.content()}>{legend(is)}</div> : null}
        </div>
      )
    }
  }
})

/**
 * The one bar that stays at the top: the small map, the figures of the gauge
 * reached, the press for the key, and the key where it is open.
 */
export const barOf = (frame: Frame): VNode => <RidgeBar frame={frame} />
