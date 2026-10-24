/**
 * The closing cue, The Glass Goes Under, played over the last slide after its
 * last beat: water climbs the glass from the foot of the frame with bubbles
 * rising in it, melting each line of the slide and the speaker's corner as its
 * surface passes, breaks white over the top, and drains away down the glass,
 * leaving beads and rivulets on an empty slide, about four seconds, kept calm
 * with a pale tint and sheen, a low slow swell, a soft heave, and letters that
 * sag and slip away.
 */
import type { Cue } from '../../deck/deck.ts'
import * as sound   from '../../sound/sound.ts'
import { Flood }    from './flood.ts'

/**
 * The closing cue over the last slide's drawing `svg`, the speaker's `corner`
 * going under with it, handing back what stops it where it stands.
 */
export const CLOSING_CUE: Cue = {
  voice: 'floodA',

  play(svg, corner) {
    sound.play(this.voice)
    const flood = new Flood(svg, corner)
    flood.play()
    return () => flood.dispose()
  }
}
