import { defineAsyncComponent } from 'vue'

/**
 * The recorded talk behind a chunk of its own, so the preload list naming every
 * file the talk reads stands in that chunk and stays out of the theme's.
 */
export const DeferredTalk = defineAsyncComponent(async () => (await import('./talk.tsx')).RecordedTalk)
