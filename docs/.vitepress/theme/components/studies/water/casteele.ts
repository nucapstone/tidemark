import { Grip } from '@tidemark/kit/controls'
import * as svg from '@tidemark/kit/drawing'
import { type ComputedRef, type Ref, computed, ref } from 'vue'

import { COLUMNS, inDrawing, snapped, useLayout } from '../../../shared/drawn.tsx'
import { type Frame, LIMITS, Tides, framed } from './tide.tsx'

export const LAYOUT = {
  narrow : { across: COLUMNS.narrow, down: 508, curves: [12, 30, 318, 214], plot: [12, 252, 318, 248] },
  wide   : { across: COLUMNS.wide, down: 348, curves: [14, 30, 372, 306], plot: [404, 14, 270, 322] }
} as const

/**
 * How many tides the curves hold.
 */
export const TIDES = 1.5

/**
 * The most a level can stand on the drawing, so the pixels' tallest crest and
 * the handle on it stay on the plate.
 */
const TALLEST = 1 + LIMITS.grow[1]

/** How a phase and a level turn into places on the curves, and a place back into a phase. */
export interface Scale {
  phase : (x: number) => number
  x     : (phase: number) => number
  y     : (level: number) => number
}

/**
 * The two tides on the drawing and the diagram they draw: how much taller and
 * how much later the pixels' tide runs, a grip on each of its crests, and the
 * pen, the cursor, the gap's bar, and the rule to the diagram, each moved in
 * place as the moment turns.
 *
 * Args:
 *   narrow : Whether the column stands the diagram beneath the curves.
 */
export class Casteele {
  readonly cursor  = ref<SVGLineElement>()
  readonly drawing = ref<SVGSVGElement>()
  readonly gapBar  = ref<SVGLineElement>()
  readonly grow    = ref(0.3)
  readonly lag     = ref(0)
  readonly pen     = ref<SVGCircleElement>()
  readonly rule    = ref<SVGLineElement>()
  readonly layout  : ComputedRef<(typeof LAYOUT)[keyof typeof LAYOUT]>
  readonly tides   = computed(() => new Tides(this.grow.value, this.lag.value))
  readonly frame   : ComputedRef<Frame>
  readonly scale   : ComputedRef<Scale>
  readonly later   : Grip
  readonly taller  : Grip

  constructor(narrow: Readonly<Ref<boolean>>) {
    this.layout = useLayout(LAYOUT, narrow)
    this.frame  = computed<Frame>(() => {
      const [left, top, across, down] = this.layout.value.plot
      const unit = (down / 2 - 30) / TALLEST
      return { ...framed(left, top, across, down), y: level => top + down / 2 - level * unit }
    })
    this.scale = computed(() => {
      const [left, top, across, down] = this.layout.value.curves
      const frame = this.frame.value
      const mid   = narrow.value ? top + down / 2 : frame.y(0)
      const size  = narrow.value ? (down / 2 - 22) / TALLEST : frame.y(0) - frame.y(1)
      return {
        phase : (x: number) => (x - left) / across * (svg.TAU * TIDES),
        x     : (phase: number) => svg.lerp(left, left + across, phase / (svg.TAU * TIDES)),
        y     : (level: number) => mid - level * size
      }
    })
    this.later = new Grip(this.lag, {
      fromPointer : event => snapped(this.scale.value.phase(inDrawing(this.drawing.value, event)[0]) - Math.PI / 2, 0.05),
      label       : 'How late the pixels’ tide runs',
      max         : LIMITS.lag[1],
      min         : LIMITS.lag[0],
      pans        : true,
      step        : 0.03,
      valueText   : value => `The pixels’ tide runs ${Math.round(Math.abs(value) / svg.TAU * 100)} percent of a tide apart`
    })
    this.taller = new Grip(this.grow, {
      fromPointer : event => {
        const mid = this.scale.value.y(0)
        return snapped((mid - inDrawing(this.drawing.value, event)[1]) / (mid - this.scale.value.y(1)) - 1, 0.03)
      },
      label     : 'How much taller the pixels’ tide stands',
      max       : LIMITS.grow[1],
      min       : LIMITS.grow[0],
      step      : 0.02,
      valueText : value => `The pixels’ tide stands ${Math.round(value * 100)} percent taller`
    })
  }

  /** Moves the pen, the cursor, the gap's bar, and the rule to the moment `phase`. */
  readonly write = (phase: number): void => {
    const [pen, cursor, gapBar] = [this.pen.value, this.cursor.value, this.gapBar.value]
    if (!pen || !cursor || !gapBar) return
    const now   = this.tides.value
    const place = this.scale.value
    const frame = this.frame.value
    const shown = phase + Math.PI / 2
    const x     = place.x(shown)
    const y     = frame.y(now.gauge(shown))
    pen.cx.baseVal.value    = frame.x(now.gap(shown))
    pen.cy.baseVal.value    = y
    cursor.x1.baseVal.value = x
    cursor.x2.baseVal.value = x
    gapBar.x1.baseVal.value = x
    gapBar.x2.baseVal.value = x
    gapBar.y1.baseVal.value = place.y(now.gauge(shown))
    gapBar.y2.baseVal.value = place.y(now.pixels(shown))
    if (!this.rule.value) return
    this.rule.value.x1.baseVal.value = x
    this.rule.value.y1.baseVal.value = y
    this.rule.value.x2.baseVal.value = frame.x(now.gap(shown))
    this.rule.value.y2.baseVal.value = y
  }
}
