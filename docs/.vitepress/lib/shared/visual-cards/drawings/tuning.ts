import * as svg from '@tidemark/kit/drawing'

import * as tuning            from '../../tuning/transfers.ts'
import { type Drawing, rule } from '../frame/kit.ts'

/**
 * Every shipped tuning setting drawn as a smooth strand from its reach on the
 * lower ruler up to its held-out network error on the upper ruler, with the
 * best and kept strands heavy over the one-standard-error band.
 */
export const transfers: Drawing = ([x, y, w, h], { letters: { caps }, pen }) => {
  const top  = y + 54
  const bot  = y + h - 54
  const fold = x + w * 0.72
  const sx   = (rms: number): number =>
    svg.lerp(x, x + w, (Math.min(rms, tuning.RULER.ceiling) - tuning.RULER.low) / (tuning.RULER.ceiling - tuning.RULER.low))
  const kmX  = (km: number): number => {
    if (km <= tuning.PLAIN_LIMIT_KM) return svg.lerp(x, x + w * 0.68, km / tuning.PLAIN_LIMIT_KM)
    const index = tuning.TAIL_KM.indexOf(km)
    const share = tuning.TAIL_KM.length > 1 ? index / (tuning.TAIL_KM.length - 1) : 1
    return svg.lerp(fold + 14, x + w, share)
  }
  const bend = (bot - top) * 0.5
  const bx   = sx(tuning.PICK.best)
  const mx   = sx(tuning.PICK.margin)
  const strokes = tuning.STRANDS.map(strand => {
    const x0     = kmX(strand.km)
    const x1     = sx(strand.rms)
    const heavy  = strand.role === 'best' || strand.role === 'kept'
    const stroke = strand.role === 'kept'
      ? pen.cold
      : strand.role === 'best'
        ? pen.gauge
        : strand.role === 'past'
          ? pen.warm
          : strand.role === 'tie' ? pen.ink : pen.quiet
    const opacity = heavy ? 1 : strand.role === 'out' ? 0.3 : 0.45
    const d       = `M${svg.fmt(x0)} ${svg.fmt(bot)} C${svg.fmt(x0)} ${svg.fmt(bot - bend)} ${svg.fmt(x1)} ${svg.fmt(top + bend)} ${svg.fmt(x1)} ${svg.fmt(top)}`
    return svg.el('path', { d, 'fill': 'none', 'opacity': String(opacity), stroke, 'stroke-linecap': 'round', 'stroke-width': heavy ? '3.5' : '1.4' })
  })
  return [
    svg.el('rect', { fill: pen.sand, height: '18', opacity: '0.28', width: svg.fmt(mx - bx), x: svg.fmt(bx), y: svg.fmt(top - 10) }),
    rule(top, x, x + w, pen.faint),
    rule(bot, x, fold - 4, pen.faint),
    rule(bot, fold + 6, x + w, pen.faint),
    ...strokes,
    ...tuning.RADII_KM.map(km => svg.circle([kmX(km), bot], km === tuning.PICK_KM ? 4.5 : 3, { fill: km === tuning.PICK_KM ? pen.cold : pen.ink })),
    svg.circle([bx, top], 5, { 'fill': 'none', 'stroke': pen.ink, 'stroke-width': '2' }),
    svg.circle([sx(tuning.PICK.rms), top], 5, { fill: pen.cold }),
    caps('Tuning trade across reaches', [x, y + 26], pen.ink, { size: 13 }),
    caps(`${tuning.PICK_KM} km ties the best inside 1 SE`, [x, y + h - 8], pen.quiet, { size: 13 })
  ].join('')
}
