import { type Card, inline } from '@tidemark/kit/chrome'
import { flag }              from '@tidemark/kit/drawing'
import { tv }                from 'tailwind-variants/lite'
import type { VNode }        from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'

type Side = (typeof analysis.TIDES)[number]

const LABELS: Readonly<Record<Side, string>> = { from: 'Reads', into: 'Read by' }
/**
 * The card's parts, after the card every gauge opens: a band standing the
 * layer staff beside the step written as its function, the name heavy and the
 * steps it reads light, closing on a tag washed in the card's hue, the step's
 * sentence beneath with its code set as code, and a well naming the steps it
 * reads and the steps reading it, each row ringed in its side's hue, its names
 * on chips washed in the same hue, closing on how many steps lie that way.
 */
const PARTS = tv({
  slots: {
    args   : 'font-300 text-quiet',
    band   : 'tm-card-band flex items-center gap-9.6 px-12.8 pt-8.8 pb-8',
    base   : 'tr w-step-card text-12.48/1.55 text-ink',
    chip   : 'rounded-3 sunken-hue/32 px-em-0.35 py-em-0.05 font-numerals text-11.52 text-ink',
    code   : 'rounded-3 bg-vp-inline px-em-0.3 py-em-0.05 font-numerals text-em-0.92 text-deep',
    count  : 'ml-auto inline-flex items-center gap-3.2 pl-8 font-numerals text-11.52 whitespace-nowrap text-quiet',
    dot    : 'solid-hue',
    glyph  : 'block size-12 pen-hue stroke-1.4',
    label  : 'tm-caps min-w-62.4',
    link   : 'flex items-baseline gap-7.2',
    links  : 'tm-card-well grid gap-7.2 px-12.8 pt-8.8 pb-10.4',
    name   : 'font-800 -tracking-0.01',
    names  : 'inline-flex min-w-0 flex-1 flex-wrap items-baseline gap-4',
    ring   : 'mt-3.52 box-border size-10 shrink-0 self-start rounded-pill border-2.5 border-hue bg-page',
    says   : 'm-0 px-12.8 pt-9.6 pb-11.2 text-quiet',
    sig    : 'min-w-0 font-numerals text-13.76 wrap-anywhere',
    staff  : 'inline-grid shrink-0 gap-2',
    tick   : 'h-2 w-8 rounded-1 bg-rule data-on:w-12 data-on:bg-hue',
    tag    : 'tm-caps ml-auto rounded-4 elevated-hue/22 px-6.4 py-0.8'
  }
})
const TOWARD: Readonly<Record<Side, string>> = { from: 'above', into: 'below' }
const SLOTS = PARTS()

/**
 * How many steps lie the given way from the held one, after the glyph of a step
 * and its edge, the count spelled out for a screen reader.
 */
function counted(side: Side, count: number): VNode {
  const said = `${count} ${count === 1 ? 'step' : 'steps'} ${TOWARD[side]}`
  return (
    <span class={SLOTS.count()} title={said}>
      <span>{edge(side)}</span>
      <span aria-hidden='true'>{count}</span>
      <span class='visually-hidden'>{said}</span>
    </span>
  )
}

/**
 * A step and the edge leaving it, drawn small beside each count, rising out of
 * the steps a step came from and falling into the steps it ends up in.
 */
const edge = (side: Side): VNode => side === 'from'
  ? (
    <svg aria-hidden='true' class={SLOTS.glyph()} viewBox='0 0 12 12'>
      <circle class={SLOTS.dot()} cx='6' cy='2.4' r='1.8' />
      <path d='M6 4.2 V7.6' />
      <rect height='3.4' rx='1' width='7' x='2.5' y='7.6' />
    </svg>
  )
  : (
    <svg aria-hidden='true' class={SLOTS.glyph()} viewBox='0 0 12 12'>
      <rect height='3.4' rx='1' width='7' x='2.5' y='1' />
      <path d='M6 4.4 V7.8' />
      <circle class={SLOTS.dot()} cx='6' cy='9.6' r='1.8' />
    </svg>
  )

/**
 * One row of the card's well, ringed in its side's hue, naming each step that
 * way on the rounded tile a code token takes, tinted in the same hue, and
 * closing on how many steps lie that way in all.
 */
const linked = (side: Side, names: readonly string[], count: number): VNode => (
  <div class={SLOTS.link()} data-side={side} style={{ '--tm-hue': analysis.ink(side) }}>
    <i class={SLOTS.ring()} />
    <span class={SLOTS.label()} style={{ color: analysis.word(side) }}>{LABELS[side]}</span>
    <span class={SLOTS.names()}>{names.map(name => <span class={SLOTS.chip()}>{name}</span>)}</span>
    {counted(side, count)}
  </div>
)

/**
 * A staff of one tick per layer standing up the band's left edge, the tick of
 * the held step's layer drawn long in its hue.
 */
const staff = (depth: number, layers: number): VNode => (
  <span aria-label={`Layer ${depth + 1} of ${layers}`} class={SLOTS.staff()} role='img'>
    {Array.from({ length: layers }, (_, layer) => <i class={SLOTS.tick()} data-on={flag(layer === depth)} />)}
  </span>
)

/**
 * The hue a card for `step` lays its band in, which the step card and the
 * promise card both set, and which every part of the card reads as the hue
 * the card hands it.
 */
export const hued = (step: analysis.Step): Record<string, string> => ({
  '--tm-card-hue' : analysis.inkOf(step),
  '--tm-hue'      : analysis.inkOf(step)
})

/**
 * The card for one step, whose band stands the layer staff beside the step
 * written as its function, the name heavy and the steps it reads light, and
 * closes on a tag naming its kind, each in the color the step's words take.
 * The step's own sentence follows with its code set as code, and the well
 * names the steps it reads and the steps that read it, each row closing on
 * how many steps lie that way.
 *
 * Args:
 *   step : The step the reader holds.
 *   plan : The laid-out graph, which the layers and both counts read.
 *   card : The card the step opens in, which seats and names the panel.
 */
export function stepCard(step: analysis.Step, plan: analysis.Laid, card: Card<analysis.Step>): VNode {
  const readBy = analysis.readers(step.name, plan.steps)
  const word   = { color: analysis.word(analysis.markOf(step)) }
  const rows   = [
    step.reads.length > 0 ? linked('from', step.reads, analysis.above(step.name, plan.steps).size - 1) : null,
    readBy.length > 0 ? linked('into', readBy, analysis.below(step.name, plan.steps).size - 1) : null
  ].filter(row => row !== null)

  return (
    <div {...card.seated} {...card.kept} class={SLOTS.base()} style={hued(step)}>
      <div class={SLOTS.band()}>
        {staff(plan.at.get(step.name)!.depth, plan.bands.length)}
        <span class={SLOTS.sig()}>
          <b class={SLOTS.name()} style={word}>{step.name}</b>
          <span class={SLOTS.args()}>{`(${step.reads.join(', ')})`}</span>
        </span>
        <span class={SLOTS.tag()} style={word}>{step.kind}</span>
      </div>
      <p class={SLOTS.says()}>{inline(step.says, SLOTS.code())}</p>
      {rows.length > 0 ? <div class={SLOTS.links()}>{rows}</div> : null}
    </div>
  )
}
