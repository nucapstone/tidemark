import type { Drawing }                   from '../frame/kit.ts'
import { anchors, pairs, residualsOf }    from './anchors.ts'
import { offset, plate, stations }        from './catalog.ts'
import { coast }                          from './coast.ts'
import { command }                        from './command.ts'
import { inputs, soundings }              from './front.ts'
import { pass, search, swath }            from './pass.ts'
import { calendar, cycle, lattice, ring } from './schedule.ts'
import { credits, keyed, rail }           from './tables.ts'
import { walk }                           from './walk.ts'

/**
 * The drawing each visual the sandbox lists sets on its card, under the key
 * the site places the visual by.
 */
export const DRAWN: Readonly<Record<string, Drawing>> = {
  'anchors'         : anchors,
  'calendar'        : calendar,
  'catalog'         : stations,
  'coast'           : coast,
  'command-line'    : command,
  'credits'         : credits,
  'cycle'           : cycle,
  'first-soundings' : soundings,
  'inputs'          : inputs,
  'keyed'           : keyed,
  'kit'             : walk,
  'lattice'         : lattice,
  'offset'          : offset,
  'pairing'         : pairs,
  'pass'            : pass,
  'plate'           : plate,
  'rail'            : rail,
  'residuals'       : residualsOf,
  'ring'            : ring,
  'swath'           : swath,
  'window'          : search
}
