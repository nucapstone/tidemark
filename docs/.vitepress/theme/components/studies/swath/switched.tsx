import { Switch } from '@tidemark/kit/controls'
import { type VNode, computed, reactive, shallowRef } from 'vue'

import type { Coast } from './coast.tsx'
import { type Key, type Paint, type Setting, SETTINGS, hueOf, strength } from './settings.tsx'

/** The size of each setting at one moment. */
export type Values = Record<Key, number>

/**
 * The settings switched on and their sum: the error anywhere across the swath,
 * the hue of the setting making the most of it, how a strip is painted there,
 * and a switch at the head of each slider in the setting's own hue.
 */
export interface Switched {
  // The error `km` off the track under `values` with the settings `on`.
  errorAt : (km: number, values?: Values, on?: Readonly<Record<Key, boolean>>) => number
  // The hue of the setting switched on making the most of the error `km` off the track.
  leadAt  : (km: number) => string
  on      : Record<Key, boolean>
  paint   : (km: number) => Paint
  toggle  : (setting: Setting, after: () => void) => VNode
  values  : () => Values
}

/** Keeps which settings are switched on, every one at first, over the sizes `coast` holds. */
export function useSwitched(coast: Coast): Switched {
  const { shape } = coast
  const on     = reactive<Record<Key, boolean>>({ curve: true, left: true, right: true, tilt: true })
  const values = (): Values => Object.fromEntries(SETTINGS.map(({ key }) => [key, shape[key].value])) as Values

  const errorAt = (km: number, at = values(), switched: Readonly<Record<Key, boolean>> = on): number =>
    SETTINGS.reduce((sum, setting) => switched[setting.key] ? sum + setting.only(at[setting.key], km) : sum, 0)

  const leadAt = (km: number): string => {
    const at = values()
    let most: Setting | undefined
    let weight = 0
    for (const setting of SETTINGS) {
      const size = Math.abs(setting.only(at[setting.key], km))
      if (on[setting.key] && (most === undefined || size > weight)) [most, weight] = [setting, size]
    }
    return most ? hueOf(most.slot) : hueOf('ink')
  }

  const paint = (km: number): Paint => {
    const size = errorAt(km)
    const any  = SETTINGS.some(setting => on[setting.key])
    return { fill: leadAt(km), lowers: size < -0.02, share: any ? strength(size) : 0 }
  }

  const toggle = (setting: Setting, after: () => void): VNode => (
    <Switch
      class='justify-self-start'
      data-switch={setting.key}
      on={on[setting.key]}
      onUpdate:on={(now: boolean) => { after(); on[setting.key] = now }}
      style={{ '--tm-switch-hue': hueOf(setting.slot) }}
    >
      <span class='caps text-ink'>{setting.name}</span>
    </Switch>
  )

  return { errorAt, leadAt, on, paint, toggle, values }
}

/**
 * The state the reader's last move began from: the sizes and the switches as
 * they stood when a slider was taken hold of or a switch pressed, and which
 * setting that move was on. Nothing is kept before the first move, so the
 * drawing opens showing no change.
 */
export function useBefore(switched: Switched) {
  const kept  = shallowRef<{ on: Record<Key, boolean>, values: Values }>()
  const moved = shallowRef<Setting>()

  /** Keeps the state as it stands, as the reader takes hold of `setting`. */
  const mark = (setting: Setting): void => {
    kept.value  = { on: { ...switched.on }, values: switched.values() }
    moved.value = setting
  }

  /** The error `km` off the track before the last move. */
  const before = (km: number): number => kept.value ? switched.errorAt(km, kept.value.values, kept.value.on) : switched.errorAt(km)

  /** The change the last move made `km` off the track. */
  const change = (km: number): number => switched.errorAt(km) - before(km)

  const hue = computed(() => moved.value ? hueOf(moved.value.slot) : hueOf('ink'))

  return { before, change, hue, mark, moved }
}

/**
 * A size on the face, signed, to two places, in the sketch's own units, with
 * a true minus sign and a figure space for zero so the column never moves.
 */
export const signed = (size: number): string => {
  const rounded = Math.round(size * 100) / 100
  if (rounded === 0) return ' 0.00'
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(2)}`
}
