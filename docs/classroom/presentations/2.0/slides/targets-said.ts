/**
 * Slide 9's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 17.16, 19.9, 25.04, 46.76], total: 52.98 }

export const SAID = {
  bath: 31.12,
  boothbay: 42.98,
  closer: 51.42,
  eight: 20.2,
  fore: 35.78,
  four: 47.58,
  machias: 29.58,
  median: 22.52,
  nine: 25.84,
  off: 9.4,
  radar: 37.24,
  seventeen: 0.9,
  spread: 21.72,
  ten: 17.16
} as const
