import * as anchors                       from './anchors.ts'
import { offset, plate, stations }        from './catalog.ts'
import { coast }                          from './coast.ts'
import { command }                        from './command.ts'
import { climb, datums }                  from './datums.ts'
import * as findings                      from './findings.ts'
import { inputs, soundings }              from './front.ts'
import { pass, products, search, swath }  from './pass.ts'
import { calendar, cycle, lattice, ring } from './schedule.ts'
import { credits, keyed, rail }           from './tables.ts'
import { walk }                           from './walk.ts'

/**
 * The drawing each visual the sandbox lists sets on its card, under the key
 * the site places the visual by.
 */
export const DRAWN: Readonly<Record<string, typeof anchors.anchors>> = {
  'anchors'         : anchors.anchors,
  'brook'           : findings.brook,
  'calendar'        : calendar,
  'causes'          : findings.causes,
  'catalog'         : stations,
  'coast'           : coast,
  'command-line'    : command,
  'compared'        : findings.compared,
  'corrections'     : findings.corrections,
  'credits'         : credits,
  'crossing'        : findings.crossing,
  'cycle'           : cycle,
  'cycle-slots'     : findings.cycles,
  'filter'          : findings.filter,
  'first-soundings' : soundings,
  'inputs'          : inputs,
  'jumps'           : findings.jumps,
  'keyed'           : keyed,
  'kit'             : walk,
  'lattice'         : lattice,
  'looks-kept'      : findings.looks,
  'offset'          : offset,
  'pairing'         : anchors.pairs,
  'pass'            : pass,
  'pass-climb'      : climb,
  'pass-lanes'      : findings.lanes,
  'passes-kept'     : products,
  'plate'           : plate,
  'portland-passes' : findings.portland,
  'rail'            : rail,
  'residuals'       : anchors.residualsOf,
  'ridges'          : findings.ridges,
  'ring'            : ring,
  'spreads'         : findings.spread,
  'spread-rings'    : findings.rings,
  'swath'           : swath,
  'telescope'       : findings.telescope,
  'tide-check'      : findings.tideCheck,
  'tide-gaps'       : findings.tideGaps,
  'tide-short'      : findings.tideShort,
  'traced'          : findings.traced,
  'transfers'       : findings.transfers,
  'two-datums'      : datums,
  'window'          : search
}
