/**
 * The worker that surveys slide 13's shore off the page's main thread,
 * answering the contour levels posted to it with a `Survey`.
 */
import { surveyed } from './closing-survey.ts'

addEventListener('message', ({ data }: MessageEvent<Float64Array>) => postMessage(surveyed([...data])))
