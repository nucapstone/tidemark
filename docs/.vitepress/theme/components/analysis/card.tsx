import { type Card, SEATING, inline } from '@tidemark/kit/chrome'
import { flag }                       from '@tidemark/kit/drawing'
import { tv }                         from 'tailwind-variants/lite'
import type { VNode }                 from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'
import {
  type Operation,
  type Process,
  type Split,
  said,
  splits
} from '../../../lib/shared/analysis/sheet.ts'

type Side = (typeof analysis.TIDES)[number]

const LABELS: Readonly<Record<Side, string>> = { from: 'Reads', into: 'Read by' }
/**
 * The card's parts, after the card every gauge opens: a band standing the
 * column staff beside the step written as its function, the name heavy and the
 * steps it reads light, closing on a tag washed in the card's hue, the step's
 * process beneath as an open box draws it, its summary over each operation on
 * a sunken tile in order, each tile's sentence and points over the settings it
 * reads in Apricot's words and the functions it runs in the numerals' face,
 * joined by a rule and a head, a split dashed round its branches side by side
 * under their labels, and a well naming the steps it reads and the steps
 * reading it, each row ringed in its side's hue, its names on chips washed in
 * the same hue, closing on how many chips the row holds. The card scrolls
 * within itself once it runs taller than the window.
 */
const PARTS = tv({
  slots: {
    args     : 'font-300 text-quiet',
    band     : 'tm-card-band flex items-center gap-9.6 px-12.8 pt-8.8 pb-8',
    base     : 'tr w-step-card scrollbar-thin overflow-y-auto overscroll-contain text-12.48/1.55 text-ink',
    branch   : 'grid min-w-0 content-start gap-6',
    branches : 'grid auto-cols-fr grid-flow-col gap-6',
    chip     : 'rounded-3 sunken-hue/32 px-em-0.35 py-em-0.05 font-numerals text-11.52 text-ink',
    code     : 'rounded-3 bg-vp-inline px-em-0.3 py-em-0.05 font-numerals text-em-0.92 text-deep',
    count    : 'ml-auto inline-flex items-center gap-3.2 pl-8 font-numerals text-11.52 whitespace-nowrap text-quiet',
    dot      : 'solid-hue',
    flow     : 'm-0 grid list-none p-0',
    glyph    : 'block size-12 pen-hue stroke-1.4',
    items    : 'm-0 list-disc pl-16 marker:text-quiet',
    joint    : 'mx-auto block h-12 w-8 pen-rule stroke-1.2',
    label    : 'min-w-62.4 caps',
    link     : 'flex items-baseline gap-7.2',
    links    : 'tm-card-well grid gap-7.2 px-12.8 pt-8.8 pb-10.4',
    name     : 'font-800 -tracking-0.01',
    names    : 'inline-flex min-w-0 flex-1 flex-wrap items-baseline gap-4',
    over     : 'font-numerals text-11.52 text-quiet uppercase',
    process  : 'grid gap-12 px-12.8 pt-9.6 pb-11.2',
    ring     : 'mt-3.52 box-border size-10 shrink-0 self-start rounded-pill border-2.5 border-hue bg-page',
    runs     : 'font-numerals text-11.52 wrap-anywhere text-deep',
    says     : 'm-0 text-quiet',
    setting  : 'font-numerals text-11.52 wrap-anywhere text-apricot-text',
    sig      : 'min-w-0 font-numerals text-13.76 wrap-anywhere',
    split    : 'grid gap-6 rounded-4 border border-dashed border-rule p-6',
    staff    : 'inline-grid shrink-0 gap-2',
    tag      : 'ml-auto rounded-4 elevated-hue/22 px-6.4 py-0.8 caps',
    tick     : 'h-2 w-8 rounded-1 bg-rule data-on:w-12 data-on:bg-hue',
    tile     : 'grid gap-3 rounded-4 border border-rule bg-sunken px-8 py-6'
  }
})
const SLOTS = PARTS()

/**
 * How many steps the held one reads or is read by, after the glyph of a step
 * and its edge, the count spelled out for a screen reader.
 */
function counted(side: Side, count: number): VNode {
  const spoken = `${LABELS[side]} ${count} ${count === 1 ? 'step' : 'steps'}`
  return (
    <span class={SLOTS.count()} title={spoken}>
      <span>{edge(side)}</span>
      <span aria-hidden='true'>{count}</span>
      <span class='visually-hidden'>{spoken}</span>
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
 * closing on how many it names.
 */
const linked = (side: Side, names: readonly string[]): VNode => (
  <div class={SLOTS.link()} data-side={side} style={{ '--tm-hue': analysis.ink(side) }}>
    <i class={SLOTS.ring()} />
    <span class={SLOTS.label()} style={{ color: analysis.word(side) }}>{LABELS[side]}</span>
    <span class={SLOTS.names()}>{names.map(name => <span class={SLOTS.chip()}>{name}</span>)}</span>
    {counted(side, names.length)}
  </div>
)

/**
 * One operation on its sunken tile, its sentence over the points beneath it, each setting it reads beside its default, and
 * each function it runs.
 */
const operated = (operation: Operation): VNode => (
  <div class={SLOTS.tile()}>
    {operation.does ? <span>{operation.does}</span> : null}
    {operation.items.length > 0
      ? <ul class={SLOTS.items()}>{operation.items.map(item => <li>{item}</li>)}</ul>
      : null}
    {operation.settings.map(setting => <span class={SLOTS.setting()}>{said(setting)}</span>)}
    {operation.runs.map(name => <span class={SLOTS.runs()}>{name}</span>)}
  </div>
)

/**
 * The operations run one after another, a rule and a head running down from
 * each to the next, a split drawing its branches side by side.
 */
const flowed = (operations: readonly (Operation | Split)[]): VNode => (
  <ol class={SLOTS.flow()}>
    {operations.map((one, index) => (
      <li>
        {index > 0 ? joint() : null}
        {splits(one) ? branched(one) : operated(one)}
      </li>
    ))}
  </ol>
)

/**
 * The rule and the head running down from one operation into the next.
 */
const joint = (): VNode => (
  <svg aria-hidden='true' class={SLOTS.joint()} viewBox='0 0 8 12'>
    <path d='M4 0 V11 M1 8 L4 11 L7 8' />
  </svg>
)

/**
 * Operations run side by side under a dashed rule naming what they split by,
 * each branch a column under its name.
 */
const branched = (sides: Split): VNode => (
  <div class={SLOTS.split()}>
    <span class={SLOTS.over()}>{sides.over}</span>
    <div class={SLOTS.branches()}>
      {sides.branches.map(branch => (
        <div class={SLOTS.branch()}>
          <span class={SLOTS.over()}>{branch.name}</span>
          {flowed(branch.operations)}
        </div>
      ))}
    </div>
  </div>
)

/**
 * A step's process as an open box draws it, its summary over every operation
 * it runs in order.
 */
const processed = (process: Process): VNode => (
  <div class={SLOTS.process()}>
    <p class={SLOTS.says()}>{process.summary}</p>
    {flowed(process.operations)}
  </div>
)

/**
 * A staff of one tick per column standing up the band's left edge, the tick
 * of the held step's column drawn long in its hue.
 */
const staff = (depth: number, columns: number): VNode => (
  <span aria-label={`Column ${depth + 1} of ${columns}`} class={SLOTS.staff()} role='img'>
    {Array.from({ length: columns }, (_, column) => <i class={SLOTS.tick()} data-on={flag(column === depth)} />)}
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

// The room `Card` seats a panel in, one window edge inside each side.
const TALLEST = { maxHeight: `calc(100dvh - ${2 * SEATING.edge}px)` }

/**
 * The card for one step, whose band stands the column staff beside the step
 * written as its function, the name heavy and the steps it reads light, and
 * closes on a tag naming its kind, each in the color the step's words take.
 * The step's process follows as its open box in the expanded view draws it,
 * or its own sentence where it declares none, and the well names the steps it
 * reads and the steps that read it, each row closing on how many it names.
 *
 * Args:
 *   step : The step the reader holds.
 *   plan : The laid-out graph, which the columns and the readers read.
 *   card : The card the step opens in, which seats and names the panel.
 */
export function stepCard(step: analysis.Step, plan: analysis.Laid, card: Card<analysis.Step>): VNode {
  const readBy = analysis.readers(step.name, plan.steps)
  const word   = { color: analysis.word(analysis.markOf(step)) }
  const rows   = [
    step.reads.length > 0 ? linked('from', step.reads) : null,
    readBy.length > 0 ? linked('into', readBy) : null
  ].filter(row => row !== null)

  return (
    <div {...card.seated} {...card.kept} class={SLOTS.base()} style={{ ...hued(step), ...TALLEST }}>
      <div class={SLOTS.band()}>
        {staff(plan.at.get(step.name)!.depth, plan.columns.length)}
        <span class={SLOTS.sig()}>
          <b class={SLOTS.name()} style={word}>{step.name}</b>
          <span class={SLOTS.args()}>{`(${step.reads.join(', ')})`}</span>
        </span>
        <span class={SLOTS.tag()} style={word}>{step.kind}</span>
      </div>
      {step.process
        ? processed(step.process)
        : <div class={SLOTS.process()}><p class={SLOTS.says()}>{inline(step.says, SLOTS.code())}</p></div>}
      {rows.length > 0 ? <div class={SLOTS.links()}>{rows}</div> : null}
    </div>
  )
}
