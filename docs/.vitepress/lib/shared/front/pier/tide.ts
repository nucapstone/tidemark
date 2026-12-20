import * as svg from '@tidemark/kit/drawing'

import type { Trace } from '../../findings/traces.ts'
import water          from './water.json' with { type: 'json' }

/**
 * Portland's hourly CO-OPS observations in centimeters on NAVD 88. For each
 * retained pass, take the lowest and highest levels within seven hours of
 * the nearest hour and the readings one hour before and after that hour.
 * The eight-hour spans of the offsets page lose the direction of the tide.
 * https://tidesandcurrents.noaa.gov/stationhome.html?id=8418150
 */
const HOURS: Readonly<Record<string, readonly number[]>> = water

/**
 * Locate a pass on a cosine tide between the observed extremes, including
 * the reading at the pass itself. The adjacent hours distinguish flood
 * from ebb. Leave a small margin at each end for marks near low water.
 */
export function phaseOf({ level, time }: Trace): number {
  const [bottom, top, before, after] = HOURS[time]!
  const low  = Math.min(level, bottom!)
  const high = Math.max(level, top!)
  const turn = Math.acos((high + low - 2 * level) / (high - low)) / svg.TAU
  return 0.03 + 0.94 * (after! >= before! ? turn : 1 - turn)
}

/**
 * A schematic tide on the shared NAVD 88 scale. These cosine curves draw
 * the central line and the two edges of its envelope, in centimeters.
 */
export function tideOf(x: (phase: number) => number, y: (cm: number) => number): { curve: string, envelope: string } {
  const wave = (center: number, amplitude: number): svg.Point[] =>
    svg.range(0, 112, 1).map(i => [x(i / 112), y(center - amplitude * Math.cos(svg.TAU * i / 112))])
  return {
    curve    : svg.trail(wave(-14, 124)),
    envelope : svg.polygon([...wave(32, 158), ...wave(-60, 92).toReversed()])
  }
}
