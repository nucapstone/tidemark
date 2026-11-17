import { type ComputedRef, type Ref, type VNode, computed } from 'vue'

import * as found           from '../../../lib/shared/findings/traces.ts'
import { MOVE }             from './figure.tsx'
import { type Family, KEY } from './page.ts'
import { portGlyph }        from './port.tsx'

/**
 * What the key reads: what every figure reads, whether a pointer or the
 * focus rests on it, its button, whether its motion has been switched on,
 * and whether the card stands open.
 */
interface Keyed {
  readonly family : Family
  readonly hot    : Ref<boolean>
  readonly key    : Ref<HTMLElement | undefined>
  readonly moving : Ref<boolean>
  readonly open   : Ref<boolean>
}

/**
 * The day of the pass the page shows as the key writes it under the gauge's
 * name, `Jul 30, 2023`, read in UTC as the pass's time is written.
 */
const DAY = new Intl.DateTimeFormat('en-US', {
  day      : 'numeric',
  month    : 'short',
  timeZone : 'UTC',
  year     : 'numeric'
})
/**
 * The canvas a gauge's name is measured on, made at the first measure.
 */
let pen: CanvasRenderingContext2D | null = null
/**
 * Every name measured once the faces have loaded, by its words.
 */
const WIDTHS = new Map<string, number>()

/**
 * Measures a gauge's name in the display face at 16 px, rounded up to a
 * whole pixel and at least 84 px, so the key's words stand on whole pixels
 * from the first render.
 */
function wholeWidth(name: string): number {
  if (typeof document === 'undefined') return 96
  const known = WIDTHS.get(name)
  if (known) return known
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return 96
  const display = getComputedStyle(document.documentElement).getPropertyValue('--tm-font-display')
  pen.font = `16px ${display || 'serif'}`
  const wide = Math.max(84, Math.ceil(pen.measureText(name).width))
  if (document.fonts.status === 'loaded') WIDTHS.set(name, wide)
  return wide
}

/**
 * Draws the key's sliders, two rules each with its knob.
 */
const sliders = (): VNode => (
  <svg aria-hidden='true' class='size-14 shrink-0' viewBox='0 0 16 16'>
    <path class='fill-none stroke-current stroke-1.5' d='M2,5 H14 M2,11 H14' />
    <circle class='fill-current' cx={10.5} cy={5} r={2.2} />
    <circle class='fill-current' cx={5.5} cy={11} r={2.2} />
  </svg>
)

/**
 * Draws the port the key opens on for the pass the page shows, smaller in a
 * `narrow` window, drawn again only once the pass or the window changes.
 */
export const usePort = (family: Family, narrow: Ref<boolean>): ComputedRef<VNode> =>
  computed(() => {
    const [width, height] = narrow.value ? [84, 52] as const : [104, 60] as const
    return portGlyph(family.trace.value, width, height)
  })

/**
 * Draws the filter's own word, which fills with the link's water while `lit`.
 */
const wordOf = (lit: boolean): VNode => (
  <span
    aria-hidden='true'
    class={
        'tm-button tm-button-compact ml-4 flex w-84 shrink-0 items-center justify-center gap-6 '
      + 'leading-16'
    }
    style={{
      '--tm-water'      : lit ? '1' : '0',
      'borderColor'     : lit ? 'var(--tm-link)' : 'transparent',
      'color'           : lit ? 'var(--tm-page)' : 'var(--tm-link)',
      'transitionDelay' : lit ? 'var(--tm-pause-link)' : '0ms'
    }}
  >
    {sliders()}Filter
  </span>
)

/**
 * Draws the key at the window's lower right corner: the port the gauge and
 * the pass meet at, the gauge's name over the pass's day, and the filter's
 * own word, which fills with the link's water while a pointer or the focus
 * rests on the key. It sinks a pixel as it is pressed and fades down out of
 * the way while the card stands open.
 */
export function keyOf(filter: Keyed, port: VNode): VNode {
  const { family, hot, key, moving, open } = filter
  const [name, trace, lit] = [family.shown.value.name, family.trace.value, hot.value]
  const day                = DAY.format(new Date(trace.time))
  const rest               = (on: boolean) => (): void => { hot.value = on }
  return (
    <div
      class={['fixed bottom-24', moving.value ? MOVE : '', open.value ? 'opacity-0' : 'opacity-100']}
      data-filter='key'
      inert={open.value}
      ref={KEY}
      style={{
        ...family.dock.key.value,
        maxWidth  : 'calc(100vw - var(--tm-space-48))',
        transform : open.value ? 'translateY(12px)' : 'none',
        zIndex    : 'calc(var(--vp-z-index-local-nav) + 2)'
      }}
    >
      <button
        aria-label={`${name}, ${day}, Filter: change the gauge or pass, now ${found.passNamed(trace)}`}
        ref={key}
        class={
            'relative flex max-w-full cursor-pointer overflow-hidden rounded-16 border border-rule '
          + 'bg-raised text-left shadow-lift outline-none focus-visible:focus-ring '
          + 'motion-safe:transition-transform duration-settle ease-glide active:translate-y-1'
        }
        type='button'
        onBlur={rest(false)}
        onClick={() => { open.value = true }}
        onFocus={rest(true)}
        onPointerenter={rest(true)}
        onPointerleave={rest(false)}
      >
        <span class='flex min-w-0 items-center gap-10 p-4 pr-8'>
          {port}
          <span class='grid min-w-0 gap-2' style={{ minWidth: `${wholeWidth(name)}px` }}>
            <span class='truncate font-title text-16 leading-20 text-ink'>{name}</span>
            {' '}
            <span class='font-text text-13 leading-16 whitespace-nowrap text-quiet tabular-nums'>
              {day}
            </span>
          </span>
          {' '}
          {wordOf(lit)}
        </span>
      </button>
    </div>
  )
}
