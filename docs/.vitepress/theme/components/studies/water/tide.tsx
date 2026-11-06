import { Stack }                from '@tidemark/kit/controls'
import * as svg                 from '@tidemark/kit/drawing'
import { tv }                   from 'tailwind-variants/lite'
import type { VNode }           from 'vue'

import { LOOK } from '../../../shared/drawn.tsx'

export type Shape = keyof typeof SHAPES

/**
 * Where a diagram stands on its drawing, and how a difference and a level turn
 * into places on it.
 */
export interface Frame {
  bottom : number
  left   : number
  right  : number
  top    : number
  x      : (gap: number) => number
  y      : (level: number) => number
}

/**
 * The hues the two arms of a diagram take, and the gauge and the pixels.
 */
export const HUES = {
  falling : 'stroke-ube-shown',
  gauge   : 'stroke-celadon-shown',
  pixels  : 'stroke-apricot-shown',
  rising  : 'stroke-seacaller-shown'
} as const

/**
 * The widest the pixels' tide grows or shrinks against the gauge's, and the
 * longest the two lag apart, as shares of a tide and as an angle of its turn.
 */
export const LIMITS = { grow: [-0.5, 0.6], lag: [-0.7, 0.7] } as const

/**
 * The three shapes `studies/water.md` names, in its own terms.
 */
const SHAPES = {
  line: {
    name : 'Vertical line',
    says : 'Two series reading the same water at the same place: no difference at any level.'
  },
  loop: {
    name : 'Loop',
    says : 'The rising and the falling tide disagree, since one series runs behind the other.'
  },
  slope: {
    name : 'Slope',
    says : 'A difference growing with the tide, a scaling error, since the tide’s range grows up the estuary.'
  }
} as const

const ORDER: readonly Shape[] = ['line', 'slope', 'loop']

/**
 * The parts of the row naming a diagram's shape, each shape's own glyph beside
 * its name, the one drawn lit, over the sentence on what it means.
 */
const NAMED = tv({
  slots: {
    base  : 'grid gap-8',
    glyph : 'block size-24 flex-none',
    row   : 'grid grid-cols-3 gap-8',
    shape : 'flex items-center gap-6 rounded-6 border border-transparent px-6 py-3 caps text-quiet',
    pen   : 'pen-quiet stroke-2'
  },

  variants: {
    lit : { true: { pen: 'pen-ink', shape: 'border-rule wash-ink/6 text-ink' } }
  }
})

/**
 * Each shape as the small glyph that names it.
 */
const GLYPHS: Record<Shape, string> = {
  line  : 'M12 3 V21',
  loop  : 'M19 3 C21 11 11 22 5 21 C3 13 13 2 19 3 Z',
  slope : 'M5 21 L19 3'
}

/**
 * A pair of tides at two places, the gauge's own a plain turn from one to minus
 * one, and the pixels' larger or smaller by `grow` and later by `lag`.
 */
export class Tides {
  readonly grow : number
  readonly lag  : number

  constructor(grow = 0, lag = 0) {
    this.grow = grow
    this.lag  = lag
  }

  gauge(phase: number): number {
    return Math.sin(phase)
  }

  pixels(phase: number): number {
    return (1 + this.grow) * Math.sin(phase - this.lag)
  }

  gap(phase: number): number {
    return this.pixels(phase) - this.gauge(phase)
  }

  /**
   * The shape the pair draws on a diagram.
   */
  get shape(): Shape {
    if (Math.abs(this.lag) > 0.02) return 'loop'
    return Math.abs(this.grow) > 0.01 ? 'slope' : 'line'
  }

  /**
   * One arm of the diagram, from low water up to high water on the rising tide
   * and back down on the falling one.
   */
  arm(rising: boolean, frame: Frame): string {
    const [from, to] = rising ? [-Math.PI / 2, Math.PI / 2] : [Math.PI / 2, Math.PI * 1.5]
    return svg.trail(svg.range(0, 48, 1).map(step => {
      const phase = svg.lerp(from, to, step / 48)
      return [frame.x(this.gap(phase)), frame.y(this.gauge(phase))] as const
    }))
  }
}

/**
 * A diagram's frame on a box of a drawing, with no difference down its middle
 * and high and low water just inside its top and its foot.
 */
export function framed(left: number, top: number, across: number, down: number, reach = 1.2): Frame {
  const middle = [left + across / 2, top + down / 2] as const
  return {
    bottom : top + down,
    left,
    right  : left + across,
    top,
    x      : gap => middle[0] + gap / reach * across / 2,
    y      : level => middle[1] - level * (down / 2 - 22)
  }
}

/**
 * What every diagram stands on: high and low water, the line of no difference,
 * and which way the difference runs.
 */
const axes = (frame: Frame): VNode => (
  <g>
    <path class='pen-grid dash-guide' d={`${svg.level(frame.y(1), frame.left, frame.right)} ${svg.level(frame.y(-1), frame.left, frame.right)}`} />
    <path class='pen-quiet dash-dotted' d={svg.plumb(frame.x(0), frame.top + 16, frame.bottom - 24)} />
    <text class={LOOK.named()} x={frame.left + 8} y={frame.y(1) + 16}>High water</text>
    <text class={LOOK.named()} x={frame.left + 8} y={frame.y(-1) - 7}>Low water</text>
    <text class={LOOK.named()} text-anchor='end' x={frame.x(0) - 8} y={frame.top + 11}>No difference</text>
    <text class={LOOK.named()} text-anchor='end' x={frame.right - 8} y={frame.bottom - 6}>Pixels higher ▸</text>
  </g>
)

/**
 * The diagram itself, the difference across and the gauge's water level up, the
 * rising tide's arm and the falling tide's each in its own hue.
 */
export const diagram = (frame: Frame, tides: Tides): VNode => (
  <g>
    {axes(frame)}
    <path class={['fill-none stroke-2.5', HUES.rising]} d={tides.arm(true, frame)} stroke-linecap='round' />
    <path class={['fill-none stroke-2.5', HUES.falling]} d={tides.arm(false, frame)} stroke-linecap='round' />
  </g>
)

/**
 * The row naming the three shapes and the sentence on the one drawn, in a slot
 * sized for its longest, so nothing moves as the shape changes.
 */
export const shaped = (shape: Shape): VNode => (
  <div class={NAMED().base()}>
    <div class={NAMED().row()}>
      {ORDER.map(one => {
        const parts = NAMED({ lit: one === shape })
        return (
          <div class={parts.shape()}>
            <svg aria-hidden='true' class={parts.glyph()} viewBox='0 0 24 24'><path class={parts.pen()} d={GLYPHS[one]} /></svg>
            <span>{SHAPES[one].name}</span>
          </div>
        )
      })}
    </div>
    <Stack aria-live='polite' shown={shape}>
      {{ default: () => ORDER.map(one => <p class={LOOK.said()} key={one}>{SHAPES[one].says}</p>) }}
    </Stack>
  </div>
)

/**
 * The line on the drawing's face, since the tide it draws is made up.
 */
export const SKETCH = 'The tide and the distances are illustrative, sized to show the shape, not measured.'
