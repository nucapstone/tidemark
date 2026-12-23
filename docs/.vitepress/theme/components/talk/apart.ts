import { defineAsyncComponent } from 'vue'

/**
 * The recorded talk behind a chunk of its own, so the preload list naming every
 * file the talk reads stands in that chunk and stays out of the theme's. A link
 * with no fragment opens on slide 1, which is asked for beside the player.
 */
export const TalkApart = defineAsyncComponent(async () => {
  // A request that fails here is left to the drawings, which ask for the slide themselves.
  if (typeof location !== 'undefined' && !location.hash)
    void import('../../../../classroom/presentations/2.0/slides/opening.ts').catch(() => false)
  return (await import('./talk.tsx')).RecordedTalk
})
