/**
 * The shore slide 13's chart is drawn from, surveyed once, ahead of the slide
 * where a worker can, and read by the slide and by the move from slide 12.
 */
import type { Scene } from '../../beats/scene.ts'
import * as survey from './closing-survey.ts'

// The survey once taken, and whether a worker has been asked for it.
const held: { asked: boolean; taken?: survey.Survey } = { asked: false }

/**
 * The chart's shore, defined in the slide, and what is read off it.
 */
export function chart(sc: Scene, levels: readonly number[]) {
  const taken = (held.taken ??= survey.surveyed(levels))
  const path = sc.el('path', { d: taken.d, id: sc.id('shore') }, sc.defs)
  return { ...taken, shore: `#${path.id}` }
}

/**
 * The points the move from slide 12 reads off the path `d`, taken from the
 * survey where `d` is its shore.
 */
export function readOff(d: string): Pick<survey.Survey, 'course' | 'trace'> {
  return held.taken?.d === d ? held.taken : { course: survey.alongPath(d, 1600), trace: survey.mainland(d) }
}

/**
 * Starts a worker surveying the shore, once, so the slide that draws the chart
 * finds it done. A page with no workers surveys as it draws.
 */
export function readyShore(levels: readonly number[]): void {
  if (held.asked || held.taken || typeof Worker === 'undefined') return
  held.asked = true
  const worker = new Worker(new URL('./closing-shore.worker.ts', import.meta.url), { type: 'module' })
  worker.addEventListener('message', ({ data }: MessageEvent<survey.Survey>) => {
    held.taken ??= data
    worker.terminate()
  })
  worker.addEventListener('error', () => worker.terminate())
  const asked = Float64Array.from(levels)
  worker.postMessage(asked, [asked.buffer])
}
