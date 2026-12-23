/** Loudness readings per second of the recording, as `site:levels` writes them. */
export const PER_SECOND = 20

/**
 * The recording's root mean square over each `1 / PER_SECOND` seconds, as a
 * share of full scale, from a chunk of its own read once it is asked for.
 */
export async function loudness(): Promise<Float32Array> {
  const { default: recorded } = await import('../../../lib/shared/talk/recording/levels.json', {
    with: { type: 'json' }
  })
  return Float32Array.from(recorded.levels, level => level / 1_000_000)
}
