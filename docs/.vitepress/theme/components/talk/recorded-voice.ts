import { clamp } from '@tidemark/kit/drawing'

import type { Voice } from '../../../../classroom/presentations/corner/rings.ts'

/**
 * A copy of the player's own sound, where the browser can supply one.
 */
interface Player extends HTMLAudioElement {
  captureStream?: () => MediaStream
  mozCaptureStream?: () => MediaStream
}

/**
 * Reads the previous 2048 samples of the recording. As in the original talk,
 * the level spans −50 to −10 dBFS and the brightness follows the difference
 * power relative to the signal power, scaled to 4 kHz.
 */
function measured(analyser: AnalyserNode): Voice {
  const samples = new Float32Array(analyser.fftSize)
  const scale = analyser.context.sampleRate / (2 * Math.PI * 4000)
  return {
    bright: 0.5,
    level: 0,
    pitch: 0.5,

    read() {
      analyser.getFloatTimeDomainData(samples)
      let power = 0
      let difference = 0
      for (let k = 0; k < samples.length; k++) {
        power += samples[k]! ** 2
        if (k > 0) difference += (samples[k]! - samples[k - 1]!) ** 2
      }
      const target = clamp((10 * Math.log10(power / samples.length + 1e-12) + 50) / 40)
      this.level += (target - this.level) * (target > this.level ? 0.6 : 0.18)
      this.bright = power ? clamp(scale * Math.sqrt(difference / power)) : 0.5
    }
  }
}

/** The player's sound routed through one context, which an element allows once. */
const routes = new WeakMap<
  HTMLAudioElement,
  { analyser: AnalyserNode; context: AudioContext; source: MediaElementAudioSourceNode; voice: Voice }
>()

/** Release the permanent speaker route only when its media element leaves the page. */
export function disposeRecordedVoice(audio: HTMLAudioElement): void {
  const route = routes.get(audio)
  if (!route) return
  routes.delete(audio)
  route.source.disconnect()
  void route.context.close()
}

/**
 * Reads the recording through the player's own route to the speakers, for a
 * browser that cannot copy the player's stream. Closing disconnects the
 * analyser while leaving the audio route standing, since the element cannot
 * take another, and each resume wakes a suspended context so Safari does not
 * silence the native player.
 */
function routedVoice(audio: Player): { close: () => void; voice: Voice } | undefined {
  let created: AudioContext | undefined
  try {
    let route = routes.get(audio)
    if (!route) {
      const context = new AudioContext()
      created = context
      const analyser = new AnalyserNode(context, { fftSize: 2048 })
      const source = context.createMediaElementSource(audio)
      source.connect(context.destination)
      route = { analyser, context, source, voice: measured(analyser) }
      routes.set(audio, route)
      created = undefined
    }
    const { analyser, context, source, voice } = route
    if (context.state === 'suspended') void context.resume()
    source.connect(analyser)
    return {
      close: () => {
        source.disconnect(analyser)
      },
      voice
    }
  } catch {
    void created?.close()
    return undefined
  }
}

/**
 * Builds the player's route inside the press that starts playback, where the
 * browser cannot copy the player's stream. A player routed through a context
 * that never left the suspended state makes no sound.
 */
export function primeVoice(audio: Player): void {
  if (!(audio.captureStream ?? audio.mozCaptureStream)) routedVoice(audio)?.close()
}

/**
 * Reads only the recording, with no connection to the microphone. A browser
 * with neither capture nor a route still plays the native audio and shows the
 * portrait.
 */
export function recordedVoice(audio: Player): { close: () => void; voice: Voice } | undefined {
  const capture = audio.captureStream ?? audio.mozCaptureStream
  if (!capture) return routedVoice(audio)
  let stream: MediaStream | undefined
  let context: AudioContext | undefined
  let stopWaiting: (() => void) | undefined
  const close = (): void => {
    stopWaiting?.()
    for (const track of stream?.getTracks() ?? []) track.stop()
    void context?.close()
    context = undefined
  }
  try {
    const copy = capture.call(audio)
    stream = copy
    context = new AudioContext()
    if (context.state === 'suspended') void context.resume()
    const analyser = new AnalyserNode(context, { fftSize: 2048 })
    if (copy.getTracks().length > 0) context.createMediaStreamSource(copy).connect(analyser)
    else {
      // A play press can come before the browser has loaded the audio track.
      const added = (): void => {
        try {
          context?.createMediaStreamSource(copy).connect(analyser)
        } catch {
          close()
        }
      }
      copy.addEventListener('addtrack', added, { once: true })
      stopWaiting = () => {
        copy.removeEventListener('addtrack', added)
      }
    }
    return { close, voice: measured(analyser) }
  } catch {
    close()
    return undefined
  }
}
