/**
 * The folder of the built site, beneath its base, that holds the recording and
 * its tracks, which `🌊 Pages` copies the master file into.
 */
export const FOLDER = 'recording'

/**
 * Where the site serves the compiled stylesheet for the embedded 2.0 talk.
 */
export const TALK_SHEET = `${FOLDER}/talk.css`

/**
 * Where the site serves each WebVTT track of the recording, from its base.
 */
export const TRACKS = {
  captions : `${FOLDER}/captions.vtt`,
  chapters : `${FOLDER}/chapters.vtt`
} as const
