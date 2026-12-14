import { useMotion }     from '@tidemark/kit/motion'
import { type MaybeElementRef, useElementVisibility, useIntervalFn, whenever } from '@vueuse/core'
import { cumsum, sum }   from 'd3-array'
import { type ComputedRef, type Ref, computed, ref } from 'vue'

import { FETCHED } from './clone.ts'

/**
 * The pace of an unpack, as `PACE` sets it.
 */
interface Pace {
  beat : number
  run  : number
}

/**
 * One tar a release spans, or one run of a SWOT pack's cycle tars, as the strip
 * names it: the file it is attached as, or for a run the first cycle's file,
 * the key of the service whose data it holds, none for a tar no service builds,
 * its name, the place on the clone it fills, none for a tar no place holds, and
 * how many tars it stands for.
 */
export interface Tar {
  asset : string
  from  : string | null
  name  : string
  place : string | null
  tars  : number
}

/**
 * The play of an unpack: the beat it stands at, which starts with every tar
 * unpacked, how much of each place it has filled there, what a press on a tar
 * does, and the tars it plays.
 */
interface Unpack {
  beat      : Readonly<Ref<number>>
  press     : (index: number) => void
  shares    : ComputedRef<Record<string, number>>
  unpacking : Unpacking
}

/**
 * The pace of an unpack: the milliseconds between one tar unpacking and the
 * next, and the beats a run of cycle tars takes, however many cycles it holds.
 */
const PACE: Pace = { beat: 360, run: 6 }

/**
 * The tars of a release in the order a fresh clone unpacks them at `pace`,
 * beside the beats each takes, the beat each starts on, and how far each place
 * on the clone has filled at a beat.
 */
export class Unpacking {
  readonly beats  : readonly number[]
  readonly count  : number
  readonly pace   : Pace
  readonly starts : readonly number[]
  readonly tars   : readonly Tar[]
  readonly total  : number

  constructor(tars: readonly Tar[], pace: Pace = PACE) {
    this.pace   = pace
    this.tars   = tars
    this.beats  = tars.map(tar => tar.tars > 1 ? pace.run : 1)
    this.count  = sum(tars, tar => tar.tars)
    this.starts = Array.from(cumsum(this.beats), (end, index) => end - this.beats[index]!)
    this.total  = sum(this.beats)
  }

  /**
   * How much of the tar at `index` has unpacked by `beat`, from 0 to 1.
   */
  done(index: number, beat: number): number {
    return Math.min(1, Math.max(0, (beat - this.starts[index]!) / this.beats[index]!))
  }

  /**
   * How much of each place a fetch fills holds by `beat`, from 0 to 1, as the
   * share of its tars unpacked, under the place's key.
   */
  shares(beat: number): Record<string, number> {
    const filling = FETCHED.map(holding => {
      const held   = this.tars.flatMap((tar, index) =>
        tar.place === holding.key ? [{ done: this.done(index, beat), tars: tar.tars }] : [])
      const filled = sum(held, ({ done, tars }) => tars * done)
      return [holding.key, filled / sum(held, ({ tars }) => tars)] as const
    })
    return Object.fromEntries(filling.filter(([, share]) => !Number.isNaN(share)))
  }

  /**
   * How many of the release's tars have unpacked by `beat`.
   */
  unpacked(beat: number): number {
    return sum(this.tars, (tar, index) => Math.floor(tar.tars * this.done(index, beat)))
  }
}

/**
 * Plays the unpack of `tars` from its first beat once `root` is first seen on
 * the screen, a beat at a time at `PACE`, and plays it again from the tar a
 * press names. It starts with every tar unpacked, as a page without script
 * shows it, and jumps to where a play ends once the site's drawings hold,
 * where a press stands at the beat its tar ends on instead.
 */
export function useUnpack(root: MaybeElementRef, tars: readonly Tar[]): Unpack {
  const unpacking         = new Unpacking(tars)
  const { total }         = unpacking
  const beat              = ref(total)
  const goal              = ref(total)
  const { paused }        = useMotion()
  const { pause, resume } = useIntervalFn(() => {
    beat.value += 1
    if (beat.value >= goal.value) pause()
  }, unpacking.pace.beat, { immediate: false })
  const play = (from: number, to: number = total): void => {
    pause()
    goal.value = to
    beat.value = paused.value ? to : from
    if (beat.value < to) resume()
  }
  const press = (index: number): void => {
    const start = unpacking.starts[index]!
    play(start, paused.value ? start + unpacking.beats[index]! : total)
  }
  whenever(useElementVisibility(root, { once: true }), () => { play(0) })
  whenever(paused, () => { play(goal.value, goal.value) })
  return { beat, press, shares: computed(() => unpacking.shares(beat.value)), unpacking }
}
