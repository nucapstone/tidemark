import type { Card }       from '@tidemark/kit/chrome'
import type * as svg       from '@tidemark/kit/drawing'
import { quantile }        from 'd3-array'
import type { Ref, VNode } from 'vue'

import { centimeters } from '../../../lib/shared/common/lengths.ts'
import type { Traced } from '../../../lib/shared/findings/gauges.ts'
import * as found      from '../../../lib/shared/findings/traces.ts'
import { screenedAt }  from '../../shared/drawn.tsx'
import * as figured    from './figure.tsx'
import type { Family } from './page.ts'

/**
 * Each hue a group of passes is drawn in, as the utilities paint it: its
 * dot, its line, its label in a drawing, its name beside a chip, and the
 * chip's own dot, each the hue's text step where the palette holds one and
 * its shown step elsewhere.
 */
export const HUES = {
  apricot: {
    dot   : 'fill-apricot-shown',
    label : 'fill-apricot-text',
    line  : 'pen-apricot-shown',
    named : 'text-apricot-text',
    spot  : 'bg-apricot-shown'
  },

  cashmere: {
    dot   : 'fill-cashmere-shown',
    label : 'fill-cashmere-text',
    line  : 'pen-cashmere-shown',
    named : 'text-cashmere-text',
    spot  : 'bg-cashmere-shown'
  },

  celadon: {
    dot   : 'fill-celadon-shown',
    label : 'fill-celadon-text',
    line  : 'pen-celadon-shown',
    named : 'text-celadon-text',
    spot  : 'bg-celadon-shown'
  },

  october: {
    dot   : 'fill-october-shown',
    label : 'fill-october-shown',
    line  : 'pen-october-shown',
    named : 'text-october-shown',
    spot  : 'bg-october-shown'
  },

  seacaller: {
    dot   : 'fill-seacaller-shown',
    label : 'fill-seacaller-shown',
    line  : 'pen-seacaller-shown',
    named : 'text-seacaller-shown',
    spot  : 'bg-seacaller-shown'
  },

  toronto: {
    dot   : 'fill-toronto-shown',
    label : 'fill-toronto-shown',
    line  : 'pen-toronto-shown',
    named : 'text-toronto-shown',
    spot  : 'bg-toronto-shown'
  },

  ube: {
    dot   : 'fill-ube-shown',
    label : 'fill-ube-text',
    line  : 'pen-ube-shown',
    named : 'text-ube-text',
    spot  : 'bg-ube-shown'
  }
} as const

export type Hue = keyof typeof HUES

/**
 * The hues the years take in turn.
 */
const YEARS: readonly Hue[] = ['cashmere', 'toronto', 'ube', 'seacaller', 'october']

/**
 * The hues of the two ways the satellite flies, Toronto northbound and Ube
 * southbound.
 */
const WAYS: readonly Hue[] = ['toronto', 'ube']

/**
 * Finds the hue of the way the satellite flew `trace`.
 */
export const flownOf = (trace: found.Trace): Hue => WAYS[trace.northbound ? 0 : 1]!

/**
 * How the figure groups a gauge's passes: as one, by the year a pass fell in,
 * or by the way the satellite flew.
 */
export type Grouped = 'none' | 'year' | 'way'

/**
 * The words each grouping's pill reads.
 */
export const GROUPED: Readonly<Record<Grouped, string>> =
  { none: 'One group', way: 'By way', year: 'By year' }

/**
 * A gauge's passes grouped one way: the group each pass falls in, and each
 * group's name, its marks' hue, and its median's hue, Apricot where the
 * passes stand as one group.
 */
export interface Grouping {
  readonly at      : readonly number[]
  readonly hues    : readonly Hue[]
  readonly key     : Grouped
  readonly medians : readonly Hue[]
  readonly names   : readonly string[]
}

/**
 * Groups the passes at `one` as `key` names.
 */
export function groupingOf(one: Traced, key: Grouped): Grouping {
  if (key === 'year') {
    const years = [...new Set(one.passes.map(trace => trace.time.slice(0, 4)))].toSorted()
    const hues  = years.map((_, index) => YEARS[index % YEARS.length]!)
    return {
      at     : one.passes.map(trace => years.indexOf(trace.time.slice(0, 4))),
      hues,
      key,
      medians : hues,
      names   : years
    }
  }
  if (key === 'way') {
    return {
      at   : one.passes.map(trace => trace.northbound ? 0 : 1),
      hues : WAYS,
      key,
      medians : WAYS,
      names   : ['North', 'South']
    }
  }
  return { at: one.passes.map(() => 0), hues: ['toronto'], key, medians: ['apricot'], names: ['Every pass'] }
}

/**
 * What every chart of the figure reads: the card a pass opens, the page's
 * family, the gauge it shows, how its passes group, which of them the
 * dropped groups leave kept, and those kept, the gauge's pass the page picks
 * where the gauge holds it, and how far either side of its usual residual the
 * charts reach.
 */
export interface Charting {
  readonly card     : Card<found.Trace>
  readonly family   : Family
  readonly grouping : Grouping
  readonly held     : readonly found.Trace[]
  readonly keeps    : readonly boolean[]
  readonly one      : Traced
  readonly picked   : found.Trace | undefined
  readonly reach    : number
}

/**
 * Finds the reach either side of a gauge's usual residual its charts span,
 * the whole fives of centimeters holding all but the farthest twentieth of
 * its passes and at least `least`, a pass past it drawn at the edge.
 */
export function reachOf(values: readonly number[], least: number): number {
  return Math.max(least, Math.ceil((quantile(values, 0.95, Math.abs) ?? least) / 5) * 5)
}

/**
 * Draws one pass's mark on a chart, a dot in its group's hue, the screen's
 * cross where the screen sets the pass aside, or a ring, which a press picks
 * and which travels to its place and fades as its group is dropped.
 */
export function markOf(
  pass  : Ref<string>,
  trace : found.Trace,
  kept  : boolean,
  [x, y] : svg.Point,
  look   : Hue | 'ring',
  r      = 2.6
): VNode {
  const on   = found.keyOf(trace) === pass.value
  const mark = (): VNode | (VNode | null)[] => {
    if (look === 'ring') return <circle class={['fill-none stroke-1.5', on ? 'stroke-ink' : 'stroke-quiet']} r={r} />
    if (trace.screened) {
      return [screenedAt([0, 0], on ? r + 1 : r), on ? <circle class='fill-none stroke-ink stroke-1' r={r + 3} /> : null]
    }
    return (
      <circle class={[on ? 'fill-ink' : HUES[look].dot, 'duration-settle motion-safe:transition-colors']}
        r={on ? r + 1 : r} />
    )
  }
  return (
    <g aria-label={`${found.passNamed(trace)}, ${centimeters(trace.residual, { signed: true })}${trace.screened ? ', set aside by the screen' : ''}`}
      class={['cursor-pointer', figured.MOVE, kept ? 'opacity-100' : 'pointer-events-none opacity-12']}
      role='button' style={{ transform: figured.at(x, y) }}
      onClick={() => { pass.value = found.keyOf(trace) }}>
      <circle class='fill-transparent' r={5} />
      {mark()}
    </g>
  )
}

