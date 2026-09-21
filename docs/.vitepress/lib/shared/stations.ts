import stations from './stations.json' with { type: 'json' }

/** One gauge as the catalog publishes it, which the render task writes from the package. */
export interface Station {
  anchor    : boolean
  datum     : string | null
  latitude  : number
  longitude : number
  name      : string
  operator  : string
  retired   : string | null
  sensor    : string | null
  station   : string
  vendor    : string | null
}

// No cast, so a column the render task stops writing fails to compile here.
export const STATIONS: readonly Station[] = stations

/** What the catalog says about one kind of gauge's own vertical reference. */
export const STANDING: Readonly<Record<'anchor' | 'target', string>> = {
  anchor : 'Its vertical reference is already established, so the comparison '
         + 'holds it as an anchor.',
  target : 'Its sensor elevation is not yet surveyed, which is the number this project is after.'
}

/** What the map says about a gauge NOAA has taken out of service. */
const REMOVED = 'NOAA has removed the station, and the catalog carries the date it went.'

/** The marks the key names, each with the sentence that says what it stands for. */
export const KEY = [
  { mark: 'anchor', name: 'Anchor', said: STANDING.anchor },
  { mark: 'target', name: 'Target', said: STANDING.target },
  { mark: 'retired', name: 'Retired', said: REMOVED }
] as const

export type Mark = (typeof KEY)[number]['mark']

/**
 * Every gauge sharing one pin, which is every gauge the catalog lists at one
 * position under one name. Two sensors on one pier are one site, whereas two
 * gauges a kilometer apart are two, however near their pins fall.
 */
export function sites(given: readonly Station[] = STATIONS): Station[][] {
  const held = new Map<string, Station[]>()
  for (const station of given) {
    const at = `${station.name}|${station.latitude}|${station.longitude}`
    held.set(at, [...held.get(at) ?? [], station])
  }
  return [...held.values()]
}
