import type { Kept } from '../holdings.ts'

/**
 * Whether `table` carries the column `join`, which joins it to every other
 * table carrying it.
 */
export const joins = (table: Kept, join: string): boolean => table.columns.some(column => column.name === join)
