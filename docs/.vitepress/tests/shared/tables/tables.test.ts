import { describe, expect, it } from 'vitest'

import { JOINS, TOLD } from '../../../lib/shared/holdings.ts'
import { joins }       from '../../../lib/shared/tables/tables.ts'
import { TABLES }      from '../../common/tables.ts'

describe('a join', () => {
  it.each([
    { carried: true,  join: 'station',      schema: 'StationSchema'     },
    { carried: false, join: 'station',      schema: 'GroundTrackSchema' },
    { carried: true,  join: 'cycle_number', schema: 'CycleSchema'       },
    { carried: false, join: 'pass_number',  schema: 'CycleSchema'       },
    { carried: true,  join: 'pass_number',  schema: 'LookSchema'        }
  ])('finds that $schema carries $join: $carried', ({ carried, join, schema }) => {
    expect(joins(TABLES.find(table => table.schema === schema)!, join)).toBe(carried)
  })

  it.each(JOINS)('tells what %s holds in the words most of the tables carrying it give it', join => {
    const words = TABLES.flatMap(table => table.columns).filter(column => column.name === join).map(column => column.holds)
    const most  = Math.max(...words.map(one => words.filter(other => other === one).length))
    expect(words.filter(one => one === TOLD.get(join))).toHaveLength(most)
  })
})
