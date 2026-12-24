/**
 * The opening cue, SWOT in Morse: a beacon spells SWOT over a low drone, one
 * letter for each part of the first slide, S bringing up the map, W its steps
 * of height and depth, O the gauges, and on T the horizon drawing across as
 * the title lands on it, then the drone opens into a chord with the tagline,
 * about four and a half seconds, so the talk's first seconds are one motion
 * and one sound.
 */
import { DURATIONS } from '@tidemark/kit/drawing'

import { ENTRANCE } from '../../corner/corner.ts'
import type { Cue } from '../../deck/talk.ts'
import * as sound from '../../sound/sound.ts'

/**
 * The part of the first slide each of the cue's notes brings in.
 */
type Part = keyof typeof PARTS

/**
 * The pieces of the stage each part names.
 */
const PARTS = {
  base: (svg: SVGSVGElement) => [svg.querySelector('.plate'), svg.querySelector('.tk-settle')],
  drawn: (svg: SVGSVGElement) => [svg.querySelector('.tk-horizon')],
  gauges: (svg: SVGSVGElement) => [...svg.querySelectorAll('.plate .gauge')],
  levels: (svg: SVGSVGElement) => [
    ...svg.querySelectorAll('.tk-rise-0, .tk-deep-0, .tk-rise-1, .tk-deep-1, .tk-rise-2, .tk-deep-2')
  ],
  tagline: (svg: SVGSVGElement) => [svg.querySelector('.tk-tagline')],
  title: (svg: SVGSVGElement) => [svg.querySelector('.tk-wordmark')]
} as const
/**
 * Each of the cue's notes, as the seconds after the cue starts, the part it
 * brings in, and the milliseconds between that part's pieces where they come
 * in one after another.
 */
const STEPS: readonly (readonly [seconds: number, part: Part, apart?: number])[] = [
  [0.1, 'base'],
  [0.82, 'levels'],
  [1.91, 'gauges', 22],
  [3.1, 'drawn'],
  [3.1, 'title'],
  [3.6, 'tagline']
]
/**
 * The opening cue over the first slide's drawing `svg`, its parts held back
 * and brought in on the cue's notes as it plays, the horizon drawing across
 * from the left, handing back what clears the notes still to come.
 */
export const OPENING_CUE: Cue & { lead: number } = {
  // The first speaker lands as the cue's last part settles, the site's fill after the last note and the
  // entrance's lead.
  lead: Math.max(...STEPS.map(([at]) => at)) + DURATIONS.fill / 1000 + ENTRANCE.lead,
  voice: 'morse',

  play(svg) {
    const pieces = STEPS.map(([, part]) => PARTS[part](svg).filter(piece => piece instanceof SVGElement))
    pieces.forEach((list, k) =>
      list.forEach(piece => {
        piece.style.transition = 'none'
        if (STEPS[k]![1] === 'drawn') piece.style.clipPath = 'inset(0 100% 0 0)'
        else piece.style.opacity = '0'
      })
    )
    sound.play(this.voice)
    const timers = STEPS.map(([at, part, apart = 0], k) =>
      setTimeout(() => {
        for (const [index, piece] of pieces[k]!.entries()) {
          if (part === 'drawn') {
            piece.style.transition = 'clip-path var(--tm-time-travel) var(--tm-glide)'
            piece.style.clipPath = 'inset(0 0 0 0)'
            continue
          }
          piece.style.transition = `opacity var(--tm-time-fill) var(--tm-glide) ${apart * index}ms`
          piece.style.opacity = ''
        }
      }, at * 1000)
    )
    return () => {
      for (const timer of timers) clearTimeout(timer)
      for (const piece of pieces.flat()) {
        for (const property of ['clipPath', 'opacity', 'transition'] as const) piece.style[property] = ''
      }
    }
  }
}
