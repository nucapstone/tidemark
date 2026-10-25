import * as svg    from '../drawing/svg.ts'
import { keyMark } from '../gauges/map/coast.ts'

/**
 * An icon of one join, drawn in a box twenty units across.
 */
const icon = (body: readonly string[]): string =>
  svg.root([0, 0, 20, 20], { 'aria-hidden': 'true', 'class': 'tr tm-keyed-icon' }, body)

/**
 * The mark each column the tables join on wears: a gauge as the site's chart
 * pins it, the craft from the Data overview's scene on the loop it repeats for
 * a cycle, and the craft looking down its two swaths for a pass.
 */
export const JOINED: Readonly<Record<string, string>> = {
  cycle_number: icon([
    svg.el('path', { class: 'tm-keyed-loop', d: 'M16.9 8.2 A7 7 0 1 1 13.2 3.8' }),
    svg.el('path', { class: 'tm-keyed-arrow', d: 'M12.4 1.6 L15.4 4.1 L11.8 5.6 Z' }),
    svg.el('rect', { class: 'tm-keyed-craft', height: 3.2, rx: 0.8, width: 5, x: 7.5, y: 7.6 }),
    svg.el('path', { class: 'tm-keyed-wing', d: 'M5.6 9.2 H7.5 M12.5 9.2 H14.4' })
  ]),

  pass_number: icon([
    svg.el('path', { class: 'tm-keyed-beam', d: 'M10 5.6 L3.4 15.6 L7.4 15.6 Z M10 5.6 L16.6 15.6 L12.6 15.6 Z' }),
    svg.el('path', { class: 'tm-keyed-strip', d: 'M2.4 16.8 H8.2 M11.8 16.8 H17.6' }),
    svg.el('rect', { class: 'tm-keyed-craft', height: 3.2, rx: 0.8, width: 5, x: 7.5, y: 2.2 }),
    svg.el('path', { class: 'tm-keyed-wing', d: 'M5.6 3.8 H7.5 M12.5 3.8 H14.4' })
  ]),

  station: keyMark('target')
}
