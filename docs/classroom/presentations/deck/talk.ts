/**
 * A talk as the step-through plays it, with the cue at each end of it.
 */
import type { Slide } from '../beats/scene.ts'
import type { Corner } from '../corner/corner.ts'
import type { Speaker } from '../corner/portraits.ts'
import type { Sounds } from '../sound/sound.ts'
import type { Take } from '../transition/transition.ts'

/**
 * A cue at one end of the talk: the sound it plays and what it does to the
 * slide it plays over, which hands back what stops it early.
 */
export interface Cue {
  play: (svg: SVGSVGElement, corner: Corner) => () => void
  voice: string
}

/**
 * A talk: its slides in order, each with its speaker, the transition after each
 * slide but the last, its two cues, and its sounds.
 */
export interface Talk {
  closing: Cue
  gaps: readonly Take[]
  opening: Cue & { lead: number }
  slides: readonly { slide: Slide; speaker: Speaker }[]
  sounds: Sounds
}
