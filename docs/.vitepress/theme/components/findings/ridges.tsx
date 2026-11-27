import { Reach, WORDS, everyValue, reaching, touching } from '@tidemark/kit/chrome'
import { useMotion }                                    from '@tidemark/kit/motion'
import * as svg                                         from '@tidemark/kit/drawing'
import { usePreferredReducedMotion }                    from '@vueuse/core'
import { tv }                                           from 'tailwind-variants/lite'
import { type CSSProperties, type VNode, computed, defineComponent, onMounted, onUnmounted, onUpdated, ref, shallowRef, useId, watch } from 'vue'

import * as ridges from '../../../lib/shared/findings/ridges.ts'
import { LOOK, useColumn } from '../../shared/drawn.tsx'
import { biasChip, legend, spreadChip } from './bars.tsx'
import { Locator } from './locator.tsx'
import { HUES, INK, QUIET, tint } from './ridging.ts'
import { useSprung, type Springs } from './springs.ts'

type Ridge = ridges.Ridge
type Group = (typeof ridges.GROUPS)[number]

/**
 * The parts of the figure: the figure's title and the heads of its groups in
 * the display capitals, a quiet caption, the one bar that stays at the top
 * with the figures of the gauge reached, and the sentence it opens on.
 */
const PARTS = tv({
  slots: {
    bar     : 'sticky z-3 grid gap-10 rounded-6 border-l-3',
    cap     : 'caps whitespace-nowrap text-quiet',
    head    : 'flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2 border-t-2 border-link pt-5',
    hint    : 'm-0 text-13 text-quiet',
    plate   : 'grid min-w-0 grid-cols-1 content-start gap-12 overflow-visible px-14 pt-12 pb-14',
    title   : 'm-0 min-w-0 font-numerals text-15 font-700 tracking-0.1 text-link uppercase',
    topic   : 'm-0 min-w-0 font-numerals text-17 font-700 tracking-0.06 text-link uppercase'
  }
})()

/**
 * The sentence naming what a ridge draws and how it reads.
 */
const CAPTION = 'Each ridge piles a gauge’s passes by residual, every ridge as tall as the next, so a wide ridge marks a '
  + 'wide spread. A ridge wider than its scale is cut at the scale’s end.'
/**
 * What the bar says while no gauge is reached.
 */
const HINT = 'Point at a gauge, tap it, or tab to it for its figures and place.'

/**
 * Where a layout sets its rows: the room beside a ridge for the figures' two
 * chips, the width of the names to its left, each row's height, how tall a
 * ridge's peak stands, and how far down its first ridge starts, in pixels,
 * beside the small map's size.
 */
interface Laid {
  readonly lift : number
  readonly map  : readonly [width: number, height: number]
  readonly name : number
  readonly room : number
  readonly row  : number
  readonly top  : number
}

const LAYOUTS = {
  phone  : { lift: 28, map: [104, 76], name: 0, room: 0, row: 70, top: 62 },
  tablet : { lift: 44, map: [150, 92], name: 140, room: 168, row: 36, top: 46 }
} as const satisfies Record<string, Laid>

/**
 * The room a row gives its bias chip's right edge and its spread chip's, from
 * the card's right edge.
 */
const CHIPS = { bias: 80, spread: 0 } as const
/**
 * The width from which the column takes the tablet's layout, in pixels.
 */
const TABLET_FROM = 560
/**
 * What the pointed ridge does while a reader points at it: how high it lifts
 * off its line, how tall each ridge stands against its own height at rest by
 * the rows it stands from the pointed one, and the spring that carries them.
 */
const MOVE = {
  damping : 0.5,
  hertz   : 2,
  lag     : 0.04,
  raise   : (phone: boolean): number => phone ? 3 : 10,
  tall    : (away: number, phone: boolean): number => away ? 0.24 : phone ? 1.08 : 1.24
} as const
const FRONT_HERTZ = 3.4
/**
 * The wash of the bar while no gauge is reached and while one is, and of the
 * row of the gauge reached.
 */
const WASH = { bar: tint('var(--tm-link)', 14), reached: tint(INK, 8), row: tint(INK, 7) } as const

/**
 * The paint one ridge takes: its outline, its middle half, the rest of it, and
 * the mark of its bias.
 */
interface Tones {
  readonly bias   : string
  readonly line   : string
  readonly middle : string
  readonly rest   : string
}

const tonesOf = (hue: string, rest: number, middle: number, bias = INK): Tones =>
  ({ bias, line: hue, middle: tint(hue, middle), rest: tint(hue, rest) })

const plainOf = (gauge: Ridge): Tones => tonesOf(HUES[gauge.anchor ? 'anchor' : 'target'], 18, 56)
const HELD: Tones   = tonesOf(INK, 34, 76, 'var(--tm-raised)')
const HOLLOW: Tones = { bias: QUIET, line: 'var(--tm-muted-shown)', middle: tint(QUIET, 18), rest: tint(QUIET, 2) }

/**
 * The tick of a ridge's bias, drawn at `x` from `base` up to the ridge's
 * height there.
 */
const tick = (x: number, base: number, top: number): string => svg.plumb(x, base, top)

const shown = (value: number | null): string => value === null ? '—' : ridges.plain(value)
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
 * Every gauge's passes piled by residual into a ridge on its group's scale. A
 * gauge a reader points at, tabs to, or taps comes forward in the ink while
 * the others flatten, with its figures and its place on the coast in the one
 * bar over every group, and a press on the bar opens the key.
 */
export const Ridges = defineComponent({
  name  : 'Ridges',
  slots : WORDS,

  setup(_, { slots }) {
    const { across, box } = useColumn()
    const { paused }      = useMotion()
    const preferred       = usePreferredReducedMotion()
    const still           = computed(() => paused.value || preferred.value === 'reduce')
    const id              = useId()
    const reach           = new Reach<Ridge | null>(shallowRef(null))
    const ringed          = shallowRef<Ridge | null>(null)
    const opened          = ref(false)
    const navTop          = ref(0)
    /** The gauge the bar last named, kept while its figures fade. */
    let lasting: Ridge | null = null

    const clear   = (): void => {
      reach.pointing.value = null
      reach.picked.value   = null
    }
    const keyed   = (event: KeyboardEvent): void => { if (event.key === 'Escape') clear() }
    const outside = (event: PointerEvent): void => {
      if (reach.picked.value && !reaching(event.target, 'gauge') && !reaching(event.target, 'header')) clear()
    }

    const paint = (springs: Springs): void => {
      box.value?.querySelectorAll<SVGGElement>('[data-part]').forEach(part => {
        const { base = '0', part: kind, station = '' } = part.dataset
        const front  = svg.clamp(springs.at(`front-${station}`))
        const raised = springs.at(`raise-${station}`)
        if (kind === 'shade') {
          part.setAttribute('transform', `translate(0 ${base}) scale(1 ${Math.max(0, raised / 9).toFixed(4)}) translate(0 -${base})`)
        } else {
          part.setAttribute('transform', `translate(0 ${(Number(base) - raised).toFixed(2)}) scale(1 ${Math.max(0.02, springs.at(`tall-${station}`, 1)).toFixed(4)}) translate(0 -${base})`)
        }
        if (kind === 'back') return
        part.style.opacity    = (kind === 'shade' ? 0.26 * front : front).toFixed(3)
        part.style.visibility = front < 0.004 ? 'hidden' : 'visible'
      })
    }
    const { go, springs } = useSprung(() => still.value, paint)
    const phone           = computed(() => across.value - 30 < TABLET_FROM)

    const aim = (): void => {
      const on = reach.shown.value
      for (const gauge of ridges.RIDGES) {
        const away = on ? ridges.awayOf(gauge, on) : 0
        const mine = on === gauge
        const pace = MOVE.hertz / (1 + MOVE.lag * Math.min(away, 8))
        springs.aim(`tall-${gauge.station}`, on ? MOVE.tall(away, phone.value) : 1, pace, on && !mine ? 1 : MOVE.damping)
        springs.aim(`raise-${gauge.station}`, mine ? MOVE.raise(phone.value) : 0, pace, mine ? MOVE.damping : 1)
        springs.aim(`front-${gauge.station}`, mine ? 1 : 0, FRONT_HERTZ)
      }
    }
    watch([reach.shown, still], () => {
      aim()
      go()
    }, { flush: 'post' })
    watch(phone, () => {
      aim()
      springs.land()
      paint(springs)
    }, { flush: 'post' })
    onUpdated(() => { paint(springs) })
    onMounted(() => {
      aim()
      springs.land()
      paint(springs)
      navTop.value = document.querySelector('.VPNav')?.clientHeight ?? 0
      document.addEventListener('keydown', keyed)
      document.addEventListener('pointerdown', outside)
    })
    onUnmounted(() => {
      document.removeEventListener('keydown', keyed)
      document.removeEventListener('pointerdown', outside)
    })

    /** Scrolls a row tabbed to out from under the bar that stays at the top. */
    const clearOfBar = (row: Element): void => {
      const bar = box.value?.querySelector('[data-header]')?.getBoundingClientRect()
      const at  = row.getBoundingClientRect()
      if (bar && at.top < bar.bottom) scrollBy(0, at.top - bar.bottom - 8)
    }

    const toggle = (gauge: Ridge): void => { reach.picked.value = reach.picked.value === gauge ? null : gauge }

    const reachable = (gauge: Ridge): Record<string, unknown> => ({
      'aria-label'     : ridges.said(gauge),
      'aria-pressed'   : reach.picked.value === gauge,
      'data-gauge'     : gauge.station,
      'onBlur'         : () => {
        if (ringed.value !== gauge) return
        ringed.value = null
        reach.release()
      },
      'onClick'        : () => { toggle(gauge) },
      'onFocus'        : (event: FocusEvent) => {
        const row = event.currentTarget as Element
        if (!row.matches(':focus-visible')) return
        ringed.value = gauge
        reach.hold(gauge)
        clearOfBar(row)
      },
      'onKeydown'      : (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        toggle(gauge)
      },
      'onPointerenter' : (event: PointerEvent) => { if (!touching(event)) reach.hold(gauge) },
      'onPointerleave' : (event: PointerEvent) => { if (!touching(event)) reach.release() },
      'role'           : 'button',
      'tabindex'       : 0
    })

    /** A ridge in `tones`, its outline and the mark of its bias `pen` wide, drawn to keep its width at any height. */
    const ridge = (gauge: Ridge, points: readonly svg.Point[], x: (value: number) => number, base: number, tones: Tones, pen: number, clip: string): VNode[] => {
      const eased = still.value ? 'none' : 'fill 240ms ease, stroke 240ms ease'
      const mark  = tick(x(gauge.bias), base, ridges.heightAt(points, x(gauge.bias)))
      return [
        <path d={ridges.areaOf(points, base)} style={{ fill: tones.rest, transition: eased }} />,
        <path clip-path={`url(#${clip})`} d={ridges.areaOf(points, base)} style={{ fill: tones.middle, transition: eased }} />,
        <path d={svg.trail(points)} fill='none' stroke-linejoin='round' stroke-width={pen} style={{ stroke: tones.line, transition: eased, vectorEffect: 'non-scaling-stroke' }} />,
        tones.bias === 'var(--tm-raised)' ? <path d={mark} stroke={INK} stroke-width={5} /> : null,
        <path d={mark} stroke={tones.bias} stroke-width={pen > 2 ? 2.4 : 2} />
      ].filter((each): each is VNode => each !== null)
    }

    return () => {
      const is    = phone.value
      const laid  = LAYOUTS[is ? 'phone' : 'tablet']
      const W     = Math.max(270, across.value - 30)
      const on    = reach.shown.value
      const fade  = (what: string, ms = 220): string => still.value ? 'none' : `${what} ${ms}ms ${svg.EASED}`
      if (on) lasting = on
      const told  = on ?? lasting
      const hue   = on ? INK : 'var(--tm-link)'
      /** The gauge the bar's figures are drawn for, the first one while none has been reached, held hidden so the bar keeps one height. */
      const sized = told ?? ridges.RIDGES[0]!

      const layer = (seen: boolean, inner: VNode): VNode => (
        <div aria-hidden={seen ? undefined : 'true'} class='min-w-0' style={{
          gridArea: '1 / 1', opacity: seen ? 1 : 0, visibility: seen ? 'visible' : 'hidden',
          transition: still.value ? 'none' : seen ? `opacity 180ms ${svg.EASED} 110ms, visibility 0ms linear 110ms` : `opacity 100ms ${svg.EASED}, visibility 0ms linear 100ms`
        }}>{inner}</div>
      )
      const title = <p class={[PARTS.title(), is ? 'truncate' : '']} style={{ color: INK }}>{sized.short}</p>
      const cell  = (
        <div class='grid min-w-0'>
          {layer(!on, <p class={PARTS.hint()}>{HINT}</p>)}
          {layer(Boolean(on), <div class='grid content-start gap-6'>{title}{factsOf(sized, is)}</div>)}
        </div>
      )
      const press = (
        <button aria-expanded={opened.value} class={[LOOK.press(), 'shrink-0 self-start whitespace-nowrap']} onClick={() => { opened.value = !opened.value }} type='button'>
          {opened.value ? 'Hide key' : 'Key'}
        </button>
      )
      const bar = (
        <div class={PARTS.bar()} data-header='' style={{
          background: on ? WASH.reached : WASH.bar, borderColor: hue, padding: is ? '8px' : '8px 10px',
          top: `${navTop.value + 8}px`, transition: still.value ? 'none' : `background-color 220ms ${svg.EASED}, border-color 220ms ${svg.EASED}`
        }}>
          <div aria-hidden='true' class='pointer-events-none absolute bg-raised' style={{ bottom: '100%', height: '9px', left: '-17px', right: '-14px' }} />
          <div class={['flex items-start', is ? 'gap-10' : 'gap-14']}>
            <Locator among={ridges.RIDGES} dot={gauge => plainOf(gauge).line} height={laid.map[1]} hue={told ? INK : hue} shown={on} still={still.value} width={laid.map[0]} />
            {is
              ? <div class='grid min-w-0 flex-1 content-start gap-8'>{cell}{press}</div>
              : [<div class='grid min-w-0 flex-1'>{cell}</div>, press]}
          </div>
          {opened.value ? legend(is) : null}
        </div>
      )

      const head = (each: Group): VNode => {
        const cut   = ridges.cutIn(each)
        const range = `${ridges.bare(each.axis.from, 0)} to ${ridges.bare(each.axis.to, 0)} cm`
        const tail  = [range, cut ? `${cut} cut` : ''].filter(Boolean).join(' · ').replaceAll(' ', '\u00a0')
        const said  = `${each.gauges.length} gauges · ${each.key === 'far' ? 'own scale ' : ''}${tail}`
        const line  = <div class={PARTS.head()}><span class={PARTS.title()}>{each.label}</span><span class={PARTS.cap()}>{said}</span></div>
        return is
          ? (
            <div class='grid gap-4'>
              {line}
              <div aria-hidden='true' class='relative h-18'>
                <span class={[PARTS.cap(), 'absolute w-82 text-center']} style={{ right: `${CHIPS.bias}px` }}>Bias</span>
                <span class={[PARTS.cap(), 'absolute w-74 text-center']} style={{ right: '0' }}>±SD</span>
              </div>
            </div>
          )
          : line
      }

      const group = (each: Group): VNode => {
        const { axis } = each
        const right  = W - laid.room
        const x      = ridges.xOn(axis, laid.name, right)
        const H      = laid.top + laid.lift + (each.gauges.length - 1) * laid.row + 8
        const bases  = each.gauges.map((_, at) => laid.top + laid.lift + at * laid.row)
        const points = each.gauges.map((gauge, at) => ridges.ridgePoints(gauge, x, bases[at]!, laid.lift))
        const written = (base: number): number => is ? base - laid.lift - 15 : base - 4
        const chipTop = (base: number): number => written(base) - (is ? 22 : 19)
        const mine   = on && each.gauges.includes(on) ? on : null
        const rowTop = (base: number): number => is ? base - laid.row + 4 : base - laid.row + 9
        return (
          <div class='grid gap-8' data-group={each.key}>
            {head(each)}
            <div class='relative'>
              <svg aria-label={`${each.label}: each gauge's passes piled by residual`} class='block h-auto w-full overflow-visible' role='group' viewBox={`0 0 ${svg.fmt(W)} ${H}`}>
                <defs>
                  {each.gauges.map((gauge, at) => (
                    <clipPath id={`${id}-${gauge.station}`} key={gauge.station}>
                      <rect height={laid.lift + 4} width={Math.max(0, x(gauge.q3) - x(gauge.q1))} x={x(gauge.q1)} y={bases[at]! - laid.lift - 4} />
                    </clipPath>
                  ))}
                </defs>
                {is
                  ? null
                  : [
                    <text class={LOOK.label()} text-anchor='middle' x={W - CHIPS.bias - 44} y={14}>BIAS</text>,
                    <text class={LOOK.label()} text-anchor='middle' x={W - 37} y={14}>±SD</text>
                  ]}
                {each.gauges.map((gauge, at) => (
                  <rect key={`row-${gauge.station}`} fill={WASH.row} height={laid.row - 2} rx={5} style={{ opacity: mine === gauge ? 1 : 0, transition: fade('opacity') }} width={W + 8} x={-4} y={rowTop(bases[at]!)} />
                ))}
                {axis.ticks.map(v => [
                  <path d={svg.plumb(x(v), 20, H)} stroke={v === 0 ? QUIET : 'var(--tm-rule)'} stroke-width={1} />,
                  <text class={LOOK.label()} text-anchor='middle' x={x(v)} y={14}>{v > 0 ? `+${v}` : String(v)}</text>
                ])}
                {each.gauges.map((gauge, at) => (
                  <g aria-hidden='true' key={`ridge-${gauge.station}`}>
                    <g data-base={bases[at]!} data-part='back' data-station={gauge.station}>
                      {ridge(gauge, points[at]!, x, bases[at]!, on && on !== gauge ? HOLLOW : plainOf(gauge), 1.4, `${id}-${gauge.station}`)}
                    </g>
                    <path d={svg.level(bases[at]!, laid.name, right)} stroke={QUIET} stroke-width={1} style={{ opacity: on === gauge ? 0 : 1, transition: fade('opacity') }} />
                  </g>
                ))}
                {each.gauges.map((gauge, at) => (
                  <g aria-hidden='true' key={`front-${gauge.station}`}>
                    <ellipse cx={(x(gauge.q1) + x(gauge.q3)) / 2} cy={bases[at]!} data-base={bases[at]!} data-part='shade' data-station={gauge.station} fill={INK} rx={(x(gauge.q3) - x(gauge.q1)) * 0.9 + 10} ry={4} />
                    <g data-base={bases[at]!} data-part='front' data-station={gauge.station}>
                      <path d={svg.trail(points[at]!)} fill='none' stroke='var(--tm-raised)' stroke-linejoin='round' stroke-width={7} style={{ vectorEffect: 'non-scaling-stroke' }} />
                      <path d={ridges.areaOf(points[at]!, bases[at]!)} fill='var(--tm-raised)' />
                      {ridge(gauge, points[at]!, x, bases[at]!, HELD, 2.6, `${id}-${gauge.station}`)}
                      <path d={svg.level(bases[at]!, laid.name, right)} stroke={HELD.line} stroke-width={2} style={{ vectorEffect: 'non-scaling-stroke' }} />
                    </g>
                  </g>
                ))}
                {each.gauges.map((gauge, at) => {
                  const base = bases[at]!
                  const lit  = on === gauge
                  return (
                    <g {...reachable(gauge)} class='cursor-pointer outline-none' key={gauge.station}>
                      <rect fill='transparent' height={laid.row} width={W} x={0} y={base - laid.row + (is ? 0 : 6)} />
                      <path d={ridges.areaOf(points[at]!, base)} fill='transparent' />
                      <rect fill='none' height={laid.row - 1} rx={5} stroke={ringed.value === gauge ? 'var(--tm-link)' : 'none'} stroke-width={2} width={W + 8} x={-4} y={rowTop(base) - 1} />
                      <text class={['pointer-events-none font-numerals text-11 tracking-0.1 uppercase', lit ? 'font-800' : 'font-600']} paint-order={lit ? undefined : 'stroke'} stroke={lit ? undefined : 'var(--tm-raised)'} stroke-linejoin='round' stroke-width={lit ? undefined : 6} style={{ fill: lit ? INK : on ? QUIET : INK }} x={0} y={written(base)}>{gauge.short}</text>
                    </g>
                  )
                })}
              </svg>
              <div aria-hidden='true' class='pointer-events-none absolute inset-0'>
                {each.gauges.map((gauge, at) => {
                  const lit: CSSProperties = {
                    boxShadow  : on === gauge ? '0 4px 12px rgb(0 0 0 / 0.22)' : '0 0 0 rgb(0 0 0 / 0)',
                    opacity    : on && on !== gauge ? 0.55 : 1,
                    transform  : on === gauge && !still.value ? `translateY(-${Math.min(4, MOVE.raise(is))}px) scale(1.06)` : 'none',
                    transition : still.value ? 'none' : `transform 360ms ${svg.EASED}, box-shadow 360ms ${svg.EASED}, opacity 220ms ${svg.EASED}`
                  }
                  const top = `${chipTop(bases[at]!)}px`
                  return [
                    <span class='absolute inline-flex rounded-full bg-raised' style={{ right: `${CHIPS.bias}px`, top, ...lit }}>{biasChip(gauge)}</span>,
                    <span class='absolute inline-flex rounded-full bg-raised' style={{ right: `${CHIPS.spread}px`, top, ...lit }}>{spreadChip(gauge)}</span>
                  ]
                })}
              </div>
            </div>
          </div>
        )
      }

      const [anchors, targets, far] = ridges.GROUPS
      return (
        <div class={LOOK.base()} data-visual='ridges' ref={box} style={{ marginTop: '0' }}>
          <section class={[LOOK.chart(), PARTS.plate()]}>
            <div class='flex min-w-0 items-baseline justify-between gap-12'>
              <p class={PARTS.topic()} style={is ? { fontSize: '15px' } : {}}>Every pass at each gauge, piled by residual</p>
              <span class={PARTS.cap()}>cm</span>
            </div>
            <p class={PARTS.hint()}>{CAPTION}</p>
            {bar}
            <div class='grid gap-28'>{group(anchors!)}{group(targets!)}{group(far!)}</div>
          </section>
          {everyValue(slots.default)}
        </div>
      )
    }
  }
})
