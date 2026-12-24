/**
 * The syllables' onsets in a voice heard a reading at a time: a rise in level
 * or change in tone over the past 120 ms, at least 70 ms after the last one.
 */
export class Onsets {
  readonly #bright = new Float32Array(32)
  readonly #heard = new Float64Array(32).fill(-10)
  #last = -10
  readonly #level = new Float32Array(32)
  #slot = 0

  clear(): void {
    this.#last = -10
    this.#slot = 0
    this.#heard.fill(-10)
  }

  /** Whether the reading of a voice at `t` seconds opens a syllable. */
  hear(t: number, { bright, level }: { bright: number; level: number }): boolean {
    let low = level
    let earliest = t
    let then = bright
    for (let i = 0; i < this.#heard.length; i++) {
      const time = this.#heard[i]!
      if (time > t || t - time > 0.12) continue
      low = Math.min(low, this.#level[i]!)
      if (time < earliest) {
        earliest = time
        then = this.#bright[i]!
      }
    }
    this.#heard[this.#slot] = t
    this.#level[this.#slot] = level
    this.#bright[this.#slot] = bright
    this.#slot = (this.#slot + 1) % this.#heard.length
    const rising = level - low >= 0.06 || Math.abs(bright - then) >= 0.12
    if (level < 0.14 || !rising || t - this.#last < 0.07) return false
    this.#last = t
    return true
  }
}
