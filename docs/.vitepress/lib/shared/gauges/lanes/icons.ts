import type { Icon, Where } from './steps.ts'

/**
 * A question's diamond.
 */
const DIAMOND = 'M0 -6.5L6.5 0L0 6.5L-6.5 0Z'
/**
 * A file with its top right corner folded over, which each step on disk draws
 * its own lines inside.
 */
const FILE = 'M-4.5 -6.5h5.5l3.5 3.5v9.5h-9ZM1 -6.5v3.5h3.5'
/**
 * The light on the front of each unit of a server, which takes a heavier
 * stroke than the icon it sits in.
 */
export const LIGHTS = 'M-3 -3.75h0.01M-3 3.75h0.01'
/**
 * A server, drawn as two rounded units stacked one over the other.
 */
const RACK = `${unit(-6.5)}${unit(1)}`
/**
 * The line each icon is drawn in, centered on the origin and about thirteen
 * units across.
 */
export const ICONED: Readonly<Record<Icon, string>> = {
  ask    : DIAMOND,
  fail   : 'M6.2 0A6.2 6.2 0 1 1 -6.2 0A6.2 6.2 0 1 1 6.2 0ZM-2.6 -2.6L2.6 2.6M2.6 -2.6L-2.6 2.6',
  join   : 'M-6 -5h4M-6 0h4M-6 5h4M-2 -5C1 -5 1 0 4 0M-2 5C1 5 1 0 4 0M4 0h2.5',
  keep   : `${FILE}M-1.5 -0.5v5M1.5 -0.5v5`,
  read   : `${FILE}M-2.5 0h5M-2.5 3h5`,
  save   : `${FILE}M0 -0.5v5M-2.5 2h5`,
  server : RACK,
  tally  : 'M-6 6H6M-4 6V1M-1.3 6V-3M1.4 6V-1M4.1 6V-6'
}
/**
 * The icon each lane's head draws beside its name, from the icons its steps
 * draw.
 */
export const LANED: Readonly<Record<Where, string>> = { disk: FILE, erddap: RACK, fetch: DIAMOND }

/**
 * One unit of a server, eleven units wide and five and a half tall with its
 * corners rounded, standing from `top` down.
 */
function unit(top: number): string {
  const arc = 'a1.6 1.6 0 0 1'
  return `M-3.9 ${top}h7.8${arc} 1.6 1.6v2.3${arc} -1.6 1.6h-7.8${arc} -1.6 -1.6v-2.3${arc} 1.6 -1.6Z`
}
