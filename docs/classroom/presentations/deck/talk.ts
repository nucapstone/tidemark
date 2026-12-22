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
 * slide but the last, its two cues, and its sounds. Where it `holds`, a slide
 * stepped forward into keeps its first frame until the transition ends or the
 * opening cue uncovers it, then plays its first beat, and the talk opens on the
 * first slide's first frame unless the address names a later stop. Otherwise a
 * slide arrives with that beat complete.
 */
export interface Talk {
  closing: Cue
  gaps: readonly Take[]
  holds?: boolean
  opening: Cue & { lead: number; reveal?: number }
  slides: readonly { slide: Slide; speaker: Speaker }[]
  sounds: Sounds
}
