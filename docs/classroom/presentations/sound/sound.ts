/**
 * The page's one output for sound, and the registries a talk's sounds join
 * as the talk opens: each voice by name, the loudness each was measured at,
 * and which are cues.
 */

/**
 * A talk's sounds: each cue's voice and each transition's, by name, and the
 * loudness each was measured at where it differs from the -26 LUFS `levelOf`
 * takes for a transition.
 */
export interface Sounds {
  cues        : Readonly<Record<string, Voice>>
  loudest     : Readonly<Record<string, number>>
  transitions : Readonly<Record<string, Voice>>
}

/**
 * A sound synthesized in the page, played at `at` on `ctx`'s clock into `out`.
 */
export type Voice = (ctx: BaseAudioContext, at: number, out: AudioNode) => void

/**
 * The voices that are cues, set at the opening cue's level.
 */
const CUE_VOICES = new Set<string>()
/**
 * Each voice's loudest 400 ms in LUFS, as ITU-R BS.1770 measures it rendered
 * offline through the page's output at full level, from which `levelOf` sets
 * each under the level a speaker talks at.
 */
const LOUDEST: Record<string, number> = {}
/**
 * Every voice a talk plays, by name, which each talk's sounds join as it loads.
 */
const VOICES: Record<string, Voice> = {}
const OUTS                          = new WeakMap<BaseAudioContext, DynamicsCompressorNode>()

let context: AudioContext | null = null

/**
 * The gain that sets `name` at -26 LUFS at its loudest, or at -24 for a cue,
 * which plays before anyone speaks.
 */
const levelOf = (name: string): number =>
  10 ** (((CUE_VOICES.has(name) ? -24 : -26) - (LOUDEST[name] ?? -26)) / 20)

/**
 * The page's one output on `ctx`: every voice goes through a compressor that
 * holds its peaks, then out.
 */
function out(ctx: BaseAudioContext): DynamicsCompressorNode {
  let squeeze = OUTS.get(ctx)
  if (!squeeze) {
    squeeze = new DynamicsCompressorNode(ctx, {
      attack    : 0.004,
      knee      : 10,
      ratio     : 4,
      release   : 0.25,
      threshold : -14
    })
    squeeze.connect(ctx.destination)
    OUTS.set(ctx, squeeze)
  }
  return squeeze
}

/**
 * Closes the page's context, ending every sound, so the next press that starts
 * sound opens a new one.
 */
export async function close(): Promise<void> {
  const closing = context
  context       = null
  await closing?.close()
}

/**
 * Joins a talk's `sounds` to the page's voices.
 */
export function join({ cues, loudest, transitions }: Sounds): void {
  Object.assign(VOICES, transitions, cues)
  Object.assign(LOUDEST, loudest)
  for (const name of Object.keys(cues)) CUE_VOICES.add(name)
}

/**
 * Plays the voice `name` a moment from now at its level, handing back the
 * context so a caller can tell whether sound runs. An interrupted transition
 * disconnects its whole voice, including notes scheduled for later.
 */
export function play(name: string, signal?: AbortSignal): AudioContext | null {
  if (signal?.aborted) return null
  const ctx   = ready()
  const voice = VOICES[name]
  if (!ctx || !voice) return null
  const level = new GainNode(ctx, { gain: levelOf(name) })
  level.connect(out(ctx))
  signal?.addEventListener('abort', () => { level.disconnect() }, { once: true })
  voice(ctx, ctx.currentTime + 0.03, level)
  return ctx
}

/**
 * The page's context, made or woken inside the press that starts sound, since
 * a browser lets sound start only from a viewer's own press.
 */
export function ready(): AudioContext | null {
  try {
    context ??= new AudioContext({ latencyHint: 'interactive' })
    if (context.state !== 'running') void context.resume()
    return context
  } catch {
    return null
  }
}
