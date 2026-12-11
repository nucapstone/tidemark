/**
 * The folder of the built site, beneath its base, that holds the recording and
 * its tracks, which `🌊 Pages` copies the master file into.
 */
export const FOLDER = 'recording'

/**
 * Where the site serves each WebVTT track of the recording, from its base.
 */
export const TRACKS = {
  captions : `${FOLDER}/captions.vtt`,
  chapters : `${FOLDER}/chapters.vtt`
} as const
